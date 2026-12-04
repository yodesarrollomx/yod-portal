# Fichas de los componentes

> Generado desde modelo.json. No editar a mano. Revisión 2026-12-04.emd-reconciliacion.1 · 2026-12-04.

## SYS-DESPACHO · El Despacho

Priorizar y aprobar trabajo de Dirección

- Tipo: tablero. Dominio: Operación. Responsable: Dirección.
- Evidencia: codigo. Producción: Registro en catálogo vivo verificado. Frontend Corcho integrado; routing exclusivo corchoGet/corchoSave a Portero propuesto bajo CHG-DESPACHO-CORCHO-PROVISIONAL-035; persistencia y aceptación autenticada pendientes..
- Entidades: tarea, comentario, borrador, decision.
- Fuente de verdad: Tareas/BANDEJA: SHEET-OPERACION mediante GAS-OPERACION. Corcho: STORE-DESPACHO-CORCHO privado; adapter provisional propuesto en GAS-PORTERO conforme CTR-DESPACHO-CORCHO..
- Evidencia: [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js#L16) — Sistema presente en el catálogo canónico; Catálogo vivo conciliado el 1-oct-2026: SYS-DESPACHO en Portal y Sistemas, destino canónico, fórmulas/validaciones comprobadas, permisos DP conservados. Seguimiento yod-portal#3 completado.; [yod-despacho/corcho.js](https://github.com/yodesarrollomx/yod-despacho/blob/32330badba66dd9b23a7413498f421aeb628c9cb/corcho.js) — Frontend Corcho integrado con CAS global, archivo/restauración y ACK; no acredita persistencia en servidor.; [yod-portal/docs/arquitectura/ppp-presentaciones.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-presentaciones.md) — Dirección autoriza por chat ejecutar generación de presentaciones desde la versión visible del PPP y conservar sus versiones en el registro existente. Contrato registrado antes de implementar; no acredita despliegue ni aceptación de futuros storyboards..
- Conexiones: CON-016 (SYS-DESPACHO → GAS-OPERACION); CON-033 (SYS-YOD-OS → SYS-DESPACHO); CON-047 (SYS-DESPACHO → GAS-PORTERO); CON-061 (SYS-DESPACHO → EXT-GMAIL); CON-DESPACHO-CORCHO-PORTERO (SYS-DESPACHO → GAS-PORTERO).
- Mejoras: A · Atención comercial sin leads olvidados; D · Referidos y reactivación con control humano; G · Bloqueos y decisiones que frenan ventas y obra; NAV · Navegación constante y mesa compartida del autón; MINI · PPP persistente con mini dashboards y evidencia inspeccionable; DUMMY · Dummy integral de interacción del autón y PPP; HILO · Conversación fija y detalle útil por interacción; MANDO · Puesto de decisión del autón con avance trazable; VOLUMENES · Piloto de navegación del agente y borrador por volúmenes; PPPPRESENTACIONES · Generar y versionar presentaciones desde el PPP visible; RETRO · Oficina retro con distribución y funciones vigentes.

## SYS-POTENCIALES · PPP · Potenciales

Evaluar alternativas y escenarios de desarrollo

- Tipo: tablero. Dominio: Ventas. Responsable: Desarrollo y Comercial.
- Evidencia: codigo. Producción: PPP patrimonial compacto publicado en PR17, commit d150ee0; Pages y regresiones Chromium/WebKit aprobados. Herramienta conversada publicada en motor b88ce380. No acredita micrófono físico, escritura privada ni equivalencia de todos los modelos/casos..
- Entidades: caso, escenario, variable_calculo, flujo_proyectado.
- Fuente de verdad: SHEET-PORTERO registra casos; libro canónico Sheets para el piloto con lectura pública verificada en v53. Los casos pendientes de migrar aún usan modelos del frontend..
- Evidencia: [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js#L17) — Sistema presente en el catálogo canónico; [potenciales-yod/mixto.html](https://github.com/yodesarrollomx/potenciales-yod/blob/4694f7db9a3de4d5415e711d090140e6a2875f01/mixto.html) — Frontend integrado por PR3 y publicado por Pages; código público incluye lectura del modelo nativo, cuerpos y flujo por etapas. Sesión y backend pendientes de verificación conjunta.; Lectura pública del caso y la lista del piloto comparadas con entradas, resultados, cuerpos y flujo nativos; coinciden. Evidencia operativa privada; no se ejecutaron POST de prueba.; Relevo del coordinador confirmado por Dirección el 5-oct: fuente activa/editor V65 idénticos, adaptador Patrimonial ausente y GET sheet-model Patrimonial con error servidor; recuperación #47 propuesta. Detalles y snapshots privados.; Coordinador reporta publicación API V66 desde V65: CAS/readback confirma siete archivos idénticos y sólo Code PPP adaptado; misma URL/scopes/ACL y editor == candidato == versión inmutable V66. GET funcional posterior pendiente; sin POST de pruebas de negocio.; Coordinador reporta GET real Patrimonial V66 aprobado y 166 celdas exactas con Sheets en el caso inspeccionado; dos escenarios conservan IDs y 269 campos, geometría pendiente. Acta privada fuera del repositorio. Vertical y otros casos no acreditados.; [potenciales-yod/ppp-agent-cards.js](https://github.com/yodesarrollomx/potenciales-yod/blob/d150ee0c323803869cc52b084a1911f09e2cdc91/ppp-agent-cards.js) — Tarjetas nativas del PPP patrimonial con datos del Store; pruebas y despliegue de PR17.; [potenciales-yod/ppp-volumes.js](https://github.com/yodesarrollomx/potenciales-yod/blob/4694f7db9a3de4d5415e711d090140e6a2875f01/ppp-volumes.js) — Borrador local aislado por caso/escenario/base de1/2/3volúmenes; cantidades independientes sin cálculo financiero, Store ni autosave; producción pendiente.; [yod-portal/docs/arquitectura/ppp-ficha-etapas.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-ficha-etapas.md) — Dirección autoriza ficha común de cinco motores, tablero nativo y reorganización conversada de etapas con Sheets y coherencia por modificación. Propuesta previa a implementación; no acredita publicación ni operación productiva.; [yod-portal/docs/arquitectura/ppp-read-validation.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-read-validation.md) — Recuperación de lectura con campo financiero inactivo explícito; conserva valores y permisos. Implementación local probada, despliegue y recorrido productivo pendientes.; [yod-portal/docs/arquitectura/ppp-presentaciones.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-presentaciones.md) — Dirección autoriza por chat ejecutar generación de presentaciones desde la versión visible del PPP y conservar sus versiones en el registro existente. Contrato registrado antes de implementar; no acredita despliegue ni aceptación de futuros storyboards.; [yod-portal/docs/arquitectura/ppp40-semilla.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp40-semilla.md) — PPP4 incremental: catálogo literal, grafo puro y semilla incompleta versionada dentro del frontend existente. Persistencia propuesta por módulo opt-in en la MISMA implementación GAS y tablas del master. Sin nueva URL, ACL, segundo motor financiero ni datos privados. Seed_id pre-alta es identidad de borrador, no board_case_id; promoción debe preservar vínculo explícito y no se presenta implementada..
- Conexiones: CON-019 (SYS-POTENCIALES → GAS-PORTERO); CON-034 (SYS-YOD-OS → SYS-POTENCIALES); CON-DESPACHO-3D-PPP (SYS-DESPACHO-3D → SYS-POTENCIALES); CON-SALUD-ACCESOS (SYS-CONTROL → SYS-POTENCIALES); CON-PPP-CARTERA-LECTURA (SYS-POTENCIALES → GAS-CRM); CON-PPP-ETAPAS-INTENCION (SVC-AUTON-CLOUD → SYS-POTENCIALES); CON-PPP-ETAPAS-ESCRITURA (SYS-POTENCIALES → GAS-PORTERO); CON-PPP-PRESENTACIONES-JOB (SYS-POTENCIALES → SVC-AUTON-CLOUD); CON-PPP-PRESENTACIONES-LISTA (SYS-POTENCIALES → GAS-SALA); CON-GRAFO-ACCESOS (SYS-CONTROL → SYS-POTENCIALES); CON-PRESENTACION-GRAFO (SYS-INVERSION → SYS-POTENCIALES).
- Mejoras: C · Cotización, plan y siguiente paso comercial; PPP · Unificar tablero y fórmulas de potencial en Sheets; NAV · Navegación constante y mesa compartida del autón; MINI · PPP persistente con mini dashboards y evidencia inspeccionable; DUMMY · Dummy integral de interacción del autón y PPP; HILO · Conversación fija y detalle útil por interacción; MANDO · Puesto de decisión del autón con avance trazable; VOLUMENES · Piloto de navegación del agente y borrador por volúmenes; VOLUMENESCANONICOS · Volúmenes nativos en todos los PPP verticales y mixtos; PPPPRESENTACIONES · Generar y versionar presentaciones desde el PPP visible; ARBOLPPP · Árbol de decisiones del PPP con reglas editables, vista previa y comparador.
- Pendientes: Backend de transporte v53 publicado en implementación existente. GET de caso y lista contrastados con el mismo libro y revisión; edición en pantalla y demás casos pendientes. Los casos no migrados conservan cálculo cliente.; GET Patrimonial y cotejo de 166 celdas sólo acreditan el caso inspeccionado; geometría, Vertical y otros casos pendientes. Parche visual y regresión Chromium aprobados según coordinador; WebKit en CI del consumer, publicación/aceptación frontend pendientes..

## SYS-TRACK · Tracks de codesarrollo

Seguir hitos de proyectos

- Tipo: tablero. Dominio: Proyectos. Responsable: Dirección y responsables de proyecto.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: proyecto, hito, actividad.
- Fuente de verdad: GAS-PORTERO para tracks individuales; GAS-CATALOGO para track de codesarrollos.
- Evidencia: [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js#L18) — Sistema presente en el catálogo canónico.
- Conexiones: CON-020 (SYS-TRACK → GAS-PORTERO); CON-035 (SYS-YOD-OS → SYS-TRACK); CON-072 (SYS-TRACK → GAS-CATALOGO).
- Mejoras: C · Cotización, plan y siguiente paso comercial.

## SYS-MIRAMAR · Real de Miramar

Gestionar trámites, inventario y costos de desarrollo

- Tipo: tablero. Dominio: Proyectos. Responsable: Desarrollo y responsable de trámites.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: proyecto, lote, hito, tramite, costo.
- Fuente de verdad: SHEET-MIRAMAR mediante GAS-MIRAMAR; alcances financieros separados.
- Evidencia: [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js#L19) — Sistema presente en el catálogo canónico.
- Conexiones: CON-026 (SYS-MIRAMAR → GAS-MIRAMAR); CON-036 (SYS-YOD-OS → SYS-MIRAMAR); CON-050 (SYS-MIRAMAR → GAS-PORTERO).
- Mejoras: E · Folio común de proyecto y datos conciliados; F · Margen por proyecto y compromisos; G · Bloqueos y decisiones que frenan ventas y obra.

## SYS-TAREAS · MOAC

Asignar y cerrar tareas semanales

- Tipo: tablero. Dominio: Operación. Responsable: Dirección y responsables de equipo.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: tarea, responsable, estado, meta, objetivo, comentario.
- Fuente de verdad: SHEET-OPERACION para tareas y SHEET-MOAC-METAS para estrategia; motores separados.
- Evidencia: [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js#L20) — Sistema presente en el catálogo canónico.
- Conexiones: CON-017 (SYS-TAREAS → GAS-OPERACION); CON-037 (SYS-YOD-OS → SYS-TAREAS); CON-045 (SYS-TAREAS → GAS-PORTERO); CON-067 (SYS-TAREAS → GAS-MOAC-METAS).
- Mejoras: E · Folio común de proyecto y datos conciliados; G · Bloqueos y decisiones que frenan ventas y obra; K · Indicadores confiables y rendimiento medido.

## SYS-FLUJO · Tesorería

Controlar bolsas, movimientos y compromisos de caja

- Tipo: tablero. Dominio: Finanzas. Responsable: Tesorería.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: bolsa, movimiento, pago_planificado, ingreso_esperado, historial.
- Fuente de verdad: SHEET-FLUJO mediante GAS-FLUJO; respaldo cifrado es copia de consulta.
- Evidencia: [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js#L21) — Sistema presente en el catálogo canónico.
- Conexiones: CON-018 (SYS-FLUJO → GAS-FLUJO); CON-038 (SYS-YOD-OS → SYS-FLUJO); CON-046 (SYS-FLUJO → GAS-PORTERO); CON-FLUJO-OBRA (SYS-FLUJO → GAS-OBRA).
- Mejoras: E · Folio común de proyecto y datos conciliados; F · Margen por proyecto y compromisos; H · Autorizaciones y evidencia antes de afectar dinero; I · Calendario único de cobros y aportaciones; J · Conciliación de recibido, banco y Tesorería; K · Indicadores confiables y rendimiento medido.

## SYS-INTERIORES · Aurum · Interiores

Seleccionar y documentar programa de interiores

- Tipo: tablero. Dominio: Proyectos. Responsable: Diseño y proyectos.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: proyecto, espacio, producto, seleccion, presupuesto, historial.
- Fuente de verdad: SHEET-INTERIORES mediante GAS-INTERIORES; no se comprobó segregación física por proyecto.
- Evidencia: [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js#L22) — Sistema presente en el catálogo canónico.
- Conexiones: CON-027 (SYS-INTERIORES → GAS-INTERIORES); CON-039 (SYS-YOD-OS → SYS-INTERIORES); CON-048 (SYS-INTERIORES → GAS-PORTERO).
- Mejoras: E · Folio común de proyecto y datos conciliados; F · Margen por proyecto y compromisos.

## SYS-INVERSION · Masterbrokers

Espacio de trabajo del Masterbroker: oferta comercial, oportunidades propias, solicitudes a YOD, red de contactos y acuerdos por expediente; presentación comercial conservada.

- Tipo: tablero. Dominio: Ventas. Responsable: Comercial.
- Evidencia: codigo. Producción: Brokers publicado y lectura autenticada de Dirección comprobada; CRM v21. Acceso individual pendiente de correo verificado; guardado en producción no probado..
- Entidades: diagnostico, proyecto, lote, supuesto, acuerdo_pago.
- Fuente de verdad: SHEET-CRM y cartera canónica; SHEET-INVERSION conserva presentación comercial.
- Evidencia: [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js#L23) — Sistema presente en el catálogo canónico; CHG-CHINCHES-SECUENCIA-20261020: voz, trazos y capturas sincronizados en componente común; archivo privado y recibo por ID/SHA256. Propuesta autorizada; publicación y backend se verifican aparte.; [yod-portal/docs/arquitectura/ppp-presentaciones.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-presentaciones.md) — Dirección autoriza por chat ejecutar generación de presentaciones desde la versión visible del PPP y conservar sus versiones en el registro existente. Contrato registrado antes de implementar; no acredita despliegue ni aceptación de futuros storyboards..
- Conexiones: CON-040 (SYS-YOD-OS → SYS-INVERSION); CON-069 (SYS-INVERSION → GAS-INVERSION); CON-071 (SYS-INVERSION → GAS-PORTERO); CON-075 (SYS-INVERSION → SYS-PLAN-POTENCIAL); CON-BROKER-PREEVALUATION (SYS-INVERSION → GAS-PORTERO); CON-INVESTOR-STORY-TEXTS (SYS-INVERSION → GAS-PLAN-POTENCIAL); CON-BROKERS-PPP-SAVED (SYS-INVERSION → GAS-PORTERO); CON-MD-PRESENTACIONES-PPP (SYS-INVERSION → GAS-SALA); CON-PRESENTACION-GRAFO (SYS-INVERSION → SYS-POTENCIALES).
- Mejoras: C · Cotización, plan y siguiente paso comercial; INV · Presentación pública para inversionistas desde Masterbrokers; PPPPRESENTACIONES · Generar y versionar presentaciones desde el PPP visible.

## SYS-MARKETING · Embudo comercial

Medir adquisición, citas, clientes y pauta

- Tipo: tablero. Dominio: Ventas. Responsable: Comercial y marketing.
- Evidencia: ejecucion. Producción: Run38157069665: 76 publicaciones Meta y Plan histórico confirmado con recibo/hash/frescura; leads_medicion_caida=false. Seis registros históricos válidos, cuatro sesiones registradas, una prueba excluida y sólo una atribución campaña/pieza. Captación/pagos/Calendar y backends originales no acreditados por esta lectura..
- Entidades: lead_agregado, cita_agregada, campaña, pieza, gasto, conversion.
- Fuente de verdad: GAS-MARKETING y GAS-PLAN-POTENCIAL para embudos; API Meta y archivos generados para publicaciones.
- Evidencia: [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js#L24) — Sistema presente en el catálogo canónico; [aurum-board/docs/ONLINE.md](https://github.com/yodesarrollomx/aurum-board/blob/6ad059cd1ed97edee894df5a9b2032d919143e0f/docs/ONLINE.md) — PR76/77 integrados. Run 38141736288 success; rama de datos agregados y lector verifican 76 publicaciones y snapshot 409673351. Main conserva PR/CI.; [aurum-board/scripts/pull_metrics.py](https://github.com/yodesarrollomx/aurum-board/blob/e3dd428a01b01d1c8b5775c7fcca408735c98357/scripts/pull_metrics.py) — PR78 integrado; run 38157069665 success. Plan lectura confirmada con hash y frescura; leads_medicion_caida=false, 76 publicaciones Meta. El lector HTTP comprueba bytes/recibo de snapshot409795880..
- Conexiones: CON-021 (SYS-MARKETING → GAS-MARKETING); CON-022 (SYS-MARKETING → GAS-PLAN-POTENCIAL); CON-041 (SYS-YOD-OS → SYS-MARKETING); CON-049 (SYS-MARKETING → GAS-PORTERO); CON-060 (EXT-META → SYS-MARKETING); CON-076 (GAS-PLAN-POTENCIAL → SYS-MARKETING); CON-077 (SYS-SALA-OPERACION → SYS-MARKETING); CON-PUBLICADOR-MARKETING (EXT-GITHUB-PUBLISHER-APP → SYS-MARKETING); CON-MARKETING-DATOS-ONLINE (SYS-MARKETING → EXT-ACTIONS); CON-PLAN-METRICAS-ONLINE (SYS-SALA → SYS-MARKETING).
- Mejoras: A · Atención comercial sin leads olvidados; B · Atribución desde campaña hasta venta; K · Indicadores confiables y rendimiento medido.

## SYS-OBRA · Obra en vivo

Capturar, verificar y autorizar avances de obra

- Tipo: tablero. Dominio: Obra. Responsable: Responsable de obra y autorizador.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: proyecto, unidad, partida, avance, rol, autorizacion.
- Fuente de verdad: GAS-OBRA y SHEET-OBRA; autorización no demuestra pago efectivo.
- Evidencia: [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js#L25) — Sistema presente en el catálogo canónico.
- Conexiones: CON-029 (SYS-OBRA → GAS-OBRA); CON-042 (SYS-YOD-OS → SYS-OBRA); CON-051 (SYS-OBRA → GAS-PORTERO).
- Mejoras: E · Folio común de proyecto y datos conciliados; F · Margen por proyecto y compromisos; H · Autorizaciones y evidencia antes de afectar dinero.

## SYS-CONTROL · Control Maestro

Administrar catálogo y registro de proyectos

- Tipo: tablero. Dominio: Gobierno. Responsable: Dirección.
- Evidencia: ejecucion. Producción: Corrección técnica publicada: servidores 52/10 y frontend de PR #14 comprobados. Catálogo y permisos contrastados con lecturas acotadas; aceptación sintética y rechazo real sin credencial. Sesión Google y modificaciones operativas reales no incluidas..
- Entidades: sistema, portal, proyecto, folio.
- Fuente de verdad: Control Maestro en Google Sheets; catálogo técnico local puede divergir.
- Evidencia: [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js#L26) — Sistema presente en el catálogo canónico; Lecturas acotadas de Portal, registro Sistemas, esquema de Bitácora y configuración de roles/permisos, sin correos ni exportación de Accesos. Pruebas descritas en control-maestro.md..
- Conexiones: CON-043 (SYS-YOD-OS → SYS-CONTROL); CON-PPP-AUDITORIA (GAS-PORTERO → SYS-CONTROL); CON-SALUD-ACCESOS (SYS-CONTROL → SYS-POTENCIALES); CON-SALUD-SALA (SYS-SALA → SYS-CONTROL); CON-SALUD-ACTIONS (SYS-CONTROL → EXT-ACTIONS); CON-HORARIOS-ACCESOS (SVC-HORARIOS-CLOUD → SYS-CONTROL); CON-GRAFO-ACCESOS (SYS-CONTROL → SYS-POTENCIALES); CON-GRAFO-ACTIONS (SYS-CONTROL → EXT-ACTIONS).
- Mejoras: E · Folio común de proyecto y datos conciliados; L · Mapa vivo, contratos y cambios verificables; PPP · Unificar tablero y fórmulas de potencial en Sheets; NUBE · Sala existente con producción y publicación comprobables en nube; MEDIOS · Continuidad de Sala con historial completo e imágenes nuevas inmutables.
- Pendientes: Catálogo local y Control Maestro deben reconciliarse sin editar silenciosamente datos operativos.

## SYS-YOD-OS · YOD OS

Integrar navegación, identidad y síntesis de tableros

- Tipo: portal. Dominio: Gobierno. Responsable: Dirección.
- Evidencia: declarado. Producción: Portal PR141 publicado en Pages (0351157). El clienteWeb y origen ya estaban registrados correctamente: OS recupera Referer de sólo origen y GSI devuelve200 en publicación escritorio/móvil. No acredita inicio de sesión personal, micrófono físico ni cobertura operativa completa de YOD. Implementado283 en rama: diagnóstico seguro de canje; publicación pendiente..
- Entidades: sistema, sesion, resumen, proyecto.
- Fuente de verdad: Catálogo de código y Control Maestro; cada indicador hereda el almacén de su dominio.
- Evidencia: [yod-portal/CLAUDE.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/CLAUDE.md#L7) — El portal integra tableros; [yod-portal/docs/arquitectura/control-maestro.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/control-maestro.md) — PR #14 integrado; doce archivos servidos comparados exactamente con commit 7e9094b y perfiles sintéticos sobre la publicación. No acredita sesiones ni escrituras reales.; [yod-portal/os/index.html](https://github.com/yodesarrollomx/yod-portal/blob/0351157a71ec9fc3c5b3beae70702c92646ece58/os/index.html) — GSI recupera origen mediante strict-origin; A/B real pasa400→200 y confirma Referer sin rutas/query. No modifica clientesOAuth ni acredita login personal completo.; CHG-CHINCHES-SECUENCIA-20261020: voz, trazos y capturas sincronizados en componente común; archivo privado y recibo por ID/SHA256. Propuesta autorizada; publicación y backend se verifican aparte..
- Conexiones: CON-033 (SYS-YOD-OS → SYS-DESPACHO); CON-034 (SYS-YOD-OS → SYS-POTENCIALES); CON-035 (SYS-YOD-OS → SYS-TRACK); CON-036 (SYS-YOD-OS → SYS-MIRAMAR); CON-037 (SYS-YOD-OS → SYS-TAREAS); CON-038 (SYS-YOD-OS → SYS-FLUJO); CON-039 (SYS-YOD-OS → SYS-INTERIORES); CON-040 (SYS-YOD-OS → SYS-INVERSION); CON-041 (SYS-YOD-OS → SYS-MARKETING); CON-042 (SYS-YOD-OS → SYS-OBRA); CON-043 (SYS-YOD-OS → SYS-CONTROL); CON-044 (SYS-YOD-OS → GAS-PORTERO); CON-052 (GAS-PLAN-POTENCIAL → SYS-YOD-OS); CON-053 (GAS-MIRAMAR → SYS-YOD-OS); CON-054 (GAS-PORTERO → SYS-YOD-OS); CON-055 (GAS-OPERACION → SYS-YOD-OS); CON-056 (GAS-CODES → SYS-YOD-OS); CON-057 (GAS-OBRA → SYS-YOD-OS); CON-065 (SYS-YOD-OS → GAS-CRM); CON-073 (SYS-YOD-OS → GAS-PORTERO-RESPALDO); CON-EMD-GITHUB-EMBED (SYS-YOD-OS → SYS-EMD); CON-OS-DESPACHO-3D (SYS-YOD-OS → SYS-DESPACHO-3D); CON-SALA-RESUMEN-OS (SYS-SALA → SYS-YOD-OS).
- Mejoras: K · Indicadores confiables y rendimiento medido; L · Mapa vivo, contratos y cambios verificables; NAV · Navegación constante y mesa compartida del autón; MINI · PPP persistente con mini dashboards y evidencia inspeccionable; DUMMY · Dummy integral de interacción del autón y PPP; HILO · Conversación fija y detalle útil por interacción; MANDO · Puesto de decisión del autón con avance trazable; VOLUMENES · Piloto de navegación del agente y borrador por volúmenes; VOLUMENESCANONICOS · Volúmenes nativos en todos los PPP verticales y mixtos; RETRO · Oficina retro con distribución y funciones vigentes; ARBOLPPP · Árbol de decisiones del PPP con reglas editables, vista previa y comparador.

## SYS-PLAN-POTENCIAL · Plan de Potencial

Captar dueños de terreno y convertirlos a videollamada y servicio de pago

- Tipo: captacion. Dominio: Ventas. Responsable: Responsable del proceso por confirmar.
- Evidencia: declarado. Producción: Lectura automática agregada confirmada; backend de captación, inventario Apps Script/Calendar/pagos por verificar..
- Entidades: lead, folio, actividad, cita.
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [plan-potencial/CLAUDE.md](https://github.com/yodesarrollomx/plan-potencial/blob/78e616f858ad593f16891d2f5158cd46d5617bc2/CLAUDE.md#L79) — Cadena comercial documentada; [sala-edicion/nube/plan_agregados.py](https://github.com/yodesarrollomx/sala-edicion/blob/a3b6c7053b3cd26333dd06878e74bb666288ce51/nube/plan_agregados.py) — Lectura de atribución del Sheet canónico comprobada mediante worker Sala; no acredita el despliegue completo del formulario, backend, pagos o Calendar..
- Conexiones: CON-023 (SYS-PLAN-POTENCIAL → GAS-PLAN-POTENCIAL); CON-075 (SYS-INVERSION → SYS-PLAN-POTENCIAL).
- Mejoras: A · Atención comercial sin leads olvidados; B · Atribución desde campaña hasta venta; C · Cotización, plan y siguiente paso comercial.
- Pendientes: Confirmación de cita depende de cruce Calendar no verificable solo con frontend.

## SYS-CROKISS · CroKiss

Editor de planos con guardado que captura prospectos

- Tipo: captacion. Dominio: Ventas. Responsable: Responsable del proceso por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: plano, prospecto, evento.
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [crokiss/CLAUDE.md](https://github.com/yodesarrollomx/crokiss/blob/3d440a21a6902fcefe79a124a804963613d5a31f/CLAUDE.md#L15) — Propósito comercial declarado.
- Conexiones: CON-024 (SYS-CROKISS → GAS-CROKISS).
- Mejoras: A · Atención comercial sin leads olvidados; B · Atribución desde campaña hasta venta.
- Pendientes: No se comprobó traslado de leads a CRM central.

## SYS-CODES-PORTAL · Portal de codesarrolladores

Gestionar inversiones, aportaciones, comprobantes, asesores y referidos

- Tipo: portal_cliente. Dominio: Ventas. Responsable: Responsable del proceso por confirmar.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: inversion, aportacion, proyecto, documento, referido, asesor.
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [Co-desarrolladores-Yod/src/App.jsx](https://github.com/yodesarrollomx/Co-desarrolladores-Yod/blob/f15154f784f204b60946985524e83a2539f40732/src/App.jsx#L28) — Entidades del portal comercial.
- Conexiones: CON-025 (SYS-CODES-PORTAL → GAS-CODES).
- Mejoras: C · Cotización, plan y siguiente paso comercial; D · Referidos y reactivación con control humano; H · Autorizaciones y evidencia antes de afectar dinero; I · Calendario único de cobros y aportaciones; J · Conciliación de recibido, banco y Tesorería.
- Pendientes: Contrato de IDs entre proyectoId propio y PRJ del Control Maestro pendiente de verificar; Alta completa y división de pagos parciales usan varias escrituras secuenciales; revisar recuperación ante fallo parcial; El agregado del tablero cenital solicita una acción ausente en el backend versionado.

## SYS-ALQUIMIA · Alquimia Urbana

Coordinar trámites y dependencias entre equipos de proyectos

- Tipo: tablero. Dominio: Proyectos. Responsable: Responsable del proceso por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: proyecto, tramite, hito.
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [alquimia-urbana/CLAUDE.md](https://github.com/yodesarrollomx/alquimia-urbana/blob/bf295e2970ad008e58fa3f216a8cfc14353cf7e8/CLAUDE.md#L8) — Separación explícita entre trámites y tareas.
- Conexiones: CON-028 (SYS-ALQUIMIA → GAS-ALQUIMIA).
- Mejoras: F · Margen por proyecto y compromisos; G · Bloqueos y decisiones que frenan ventas y obra.
- Pendientes: Backend no versionado en este repositorio.

## SYS-SALA · Sala de Edición

Proponer, decidir y producir contenido con compuertas humanas

- Tipo: produccion. Dominio: Ventas. Responsable: Editores y producción.
- Evidencia: ejecucion. Producción: PR308 integrado y recorridos 38688574369/38688574251/38688731578/38688574178 success en el alcance auditado: Pages y snapshots exactos, productor sin trabajos nuevos y ejecutor sin pendientes. Recepción de correo, equivalencia completa, fallos históricos y producción nueva no acreditados. Nueva externalización de medios propuesta, desactivada y sin canario..
- Entidades: pieza, version, propuesta, decision, peticion, produccion, regla, motor, trabajo_cola.
- Fuente de verdad: SHEET-SALA: propuestas, decisiones, producción, reglas, motores y cola; archivos de repositorio son superficie o respaldo.
- Evidencia: [sala-edicion/CLAUDE.md](https://github.com/yodesarrollomx/sala-edicion/blob/dd62430eda613b73b703a3b9052214cbdd432ea7/CLAUDE.md#L29) — Decisiones reservadas a editores; [sala-edicion/nube/sala_cliente.py](https://github.com/yodesarrollomx/sala-edicion/blob/dd62430eda613b73b703a3b9052214cbdd432ea7/nube/sala_cliente.py#L42) — El cliente automático impide decisiones editoriales antes de la red; [sala-edicion/nube/sala_productor.py](https://github.com/yodesarrollomx/sala-edicion/blob/dd62430eda613b73b703a3b9052214cbdd432ea7/nube/sala_productor.py#L130) — El productor planifica compuertas de producción; [sala-edicion/nube/sala_ejecutor.py](https://github.com/yodesarrollomx/sala-edicion/blob/dd62430eda613b73b703a3b9052214cbdd432ea7/nube/sala_ejecutor.py#L48) — El ejecutor solo admite etapas habilitadas por configuración; [sala-edicion/docs/SALA-ONLINE.md](https://github.com/yodesarrollomx/sala-edicion/blob/73902861db96d213a07f788996f50fdcf3c65566/docs/SALA-ONLINE.md) — PR265 integrado. Revisión 38141812652 y Pages 38141874311 success; publicación exacta del snapshot 409673426 y diagnóstico agregado sin filas privadas.; [sala-edicion/docs/PLAN-ONLINE.md](https://github.com/yodesarrollomx/sala-edicion/blob/a3b6c7053b3cd26333dd06878e74bb666288ce51/docs/PLAN-ONLINE.md) — PR266/267/268 integrados. Run 38156397507 success: cuenta de servicio existente con permiso lector, consulta autenticada GViz sólo cuando Sheets API está deshabilitada, columnas permitidas, exclusión de prueba y publicación verificada. Fuente no modificada.; [sala-edicion/nube/medios_reconexion.py](https://github.com/yodesarrollomx/sala-edicion/blob/159d932cd81c2d2c3fda31a862ea60fc0b3ae667/nube/medios_reconexion.py) — PR269 integrado. Run38159239581 success: dos voces originales recuperadas verificadas por MD5/SHA256/tamaño y dos referencias técnicas de COLA actualizadas y leídas de vuelta. Todos los campos operativos/aprobaciones conservados; acuse privado subido y releído byte exacto.; [sala-edicion/docs/SALA-CIERRE-ONLINE.md](https://github.com/yodesarrollomx/sala-edicion/blob/4582fc3c42a2ac8459dea7d553c42f9719f07962/docs/SALA-CIERRE-ONLINE.md) — PR270/271 y run38166137118 acreditan cierre, productor/ejecutor y comparación aislada con16 archivos privados byte-verificados. Correo diario registrado y entrada aceptada; recepción y equivalencia completa pendientes.; Ampliación técnica autorizada por Dirección en la conversación actual: recuperación de transporte, publicación acumulativa, correo trazable y conciliación de chinches. Registro previo; la fuente no acredita despliegue. Registro local: docs/arquitectura/sala-nube-20261015.md.; [sala-edicion/docs/SALA-ONLINE.md](https://github.com/yodesarrollomx/sala-edicion/blob/e4da08887e45e984be8ea945ce607db464b0fb52/docs/SALA-ONLINE.md) — PR308 integrado; cinco CI del head revisado en verde. Pages 38688574369, Plan 38688574251 y Revisión 38688731578 success; hijos Pages 38688736093 y 38689030877 confirmaron snapshot y data_sha exactos. Cierre 38688574178 success con acuse privado byte-verificado y cero escrituras de negocio. No acredita correo recibido, producción nueva ni offload.; CHG-SALA-MESA-LOCAL-20261020: caché de consulta por sesión con actualización en segundo plano; registro previo, sin permisos restaurados ni rendimiento productivo acreditado.; CHG-CHINCHES-SECUENCIA-20261020: voz, trazos y capturas sincronizados en componente común; archivo privado y recibo por ID/SHA256. Propuesta autorizada; publicación y backend se verifican aparte..
- Conexiones: CON-031 (SYS-SALA → GAS-SALA); CON-063 (SYS-SALA → EXT-ACTIONS); CON-064 (SYS-SALA-OPERACION → SYS-SALA); CON-PUBLICADOR-SALA (EXT-GITHUB-PUBLISHER-APP → SYS-SALA); CON-SALA-SNAPSHOT-ONLINE (SYS-SALA → EXT-ACTIONS); CON-PLAN-SHEETS-ONLINE (SHEET-PLAN-POTENCIAL → SYS-SALA); CON-PLAN-METRICAS-ONLINE (SYS-SALA → SYS-MARKETING); CON-SALUD-SALA (SYS-SALA → SYS-CONTROL); CON-SALA-MEDIOS-PUBLICOS (SYS-SALA → EXT-ACTIONS); CON-SALA-RESUMEN-OS (SYS-SALA → SYS-YOD-OS).
- Mejoras: B · Atribución desde campaña hasta venta; NUBE · Sala existente con producción y publicación comprobables en nube; MEDIOS · Continuidad de Sala con historial completo e imágenes nuevas inmutables.
- Pendientes: Cambios de infraestructura y documentos históricos requieren reconciliación.

## SYS-SALA-OPERACION · Herramientas de producción

Ejecutar utilidades de producción y coordinación de contenido

- Tipo: automatizacion. Dominio: Ventas. Responsable: Responsable del proceso por confirmar.
- Evidencia: pendiente. Producción: No verificado en despliegue.
- Entidades: pieza, estado, archivo.
- Fuente de verdad: Sistema privado; detalle técnico restringido.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-064 (SYS-SALA-OPERACION → SYS-SALA); CON-077 (SYS-SALA-OPERACION → SYS-MARKETING); CON-078 (SYS-SALA-OPERACION → GAS-AUX-METRICAS).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Repositorio contiene activos y datos de operación; cobertura pública limitada a metadatos técnicos.

## SYS-OBRA-CLIENTE · Obra · módulo cliente

Publicar avance aprobado y gestionar pagos, documentos, dudas y gastos

- Tipo: portal_cliente. Dominio: Obra. Responsable: Responsable del proceso por confirmar.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: unidad, pago, documento, duda, foto, gasto.
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [yod-portal/obra-app/motor/ObraCliente.gs](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/obra-app/motor/ObraCliente.gs#L25) — Esquemas del módulo cliente.
- Conexiones: CON-030 (SYS-OBRA-CLIENTE → GAS-OBRA-CLIENTE).
- Mejoras: H · Autorizaciones y evidencia antes de afectar dinero; I · Calendario único de cobros y aportaciones; J · Conciliación de recibido, banco y Tesorería.
- Pendientes: No se comprobó conciliación con Tesorería.

## SYS-AURUM-EXPERIENCIA · Experiencia Aurum

Redirigir preservando query y fragmento al sitio externo de Experiencia Aurum

- Tipo: redirect. Dominio: Ventas. Responsable: Responsable del proceso por confirmar.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: lead, respuesta.
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [yod-portal/docs/EXPEDIENTE.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/EXPEDIENTE.md#L48) — Dependencia de negocio externa con identidad separada; [aurum-experiencia/index.html](https://github.com/yodesarrollomx/aurum-experiencia/blob/b67d48a8935c6747caf146cb0b69d25ea5a7ad21/index.html#L23) — El repo clonado contiene redirect, no la aplicación de captación.
- Conexiones: CON-074 (SYS-AURUM-EXPERIENCIA → EXT-AURUM-WEB).
- Mejoras: K · Indicadores confiables y rendimiento medido.
- Pendientes: Mantener separación de marca y portal decidida anteriormente.

## SYS-EMD · Evaluación de personas

Evaluación privada y seguimiento de revisiones

- Tipo: aplicacion_auxiliar. Dominio: Personas. Responsable: Responsable del proceso por confirmar.
- Evidencia: pendiente. Producción: No verificado en despliegue.
- Entidades: evaluacion, revision, chinche, contacto_preparado.
- Fuente de verdad: Sistema privado; detalle técnico restringido.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-032 (SYS-EMD → GAS-EMD); CON-EMD-DRAFTS-LOCAL (SYS-EMD → STORE-EMD-DRAFTS); CON-EMD-GITHUB-EMBED (SYS-YOD-OS → SYS-EMD).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: No hay evidencia de integración transaccional con YOD OS; mantener datos y permisos privados.

## SYS-PINTARRON · Pintarrón

Mostrar estado de sesiones a partir de un recurso cifrado

- Tipo: aplicacion_auxiliar. Dominio: Gobierno. Responsable: Responsable del proceso por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: sesion.
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [pintarron/README.md](https://github.com/yodesarrollomx/pintarron/blob/8978b9aa926738c379b9721ea021d59abf193f82/README.md#L3) — Arquitectura declarada de contenido cifrado.
- Conexiones: Ninguna integración comprobada.
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: No hay evidencia de integración con procesos ERP.

## SYS-SITIO-ORG · Sitio de organización

Alojar portada y configuración de dirección pública

- Tipo: infraestructura. Dominio: Infraestructura. Responsable: Responsable del proceso por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: .
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [yodesarrollomx.github.io/README.md](https://github.com/yodesarrollomx/yodesarrollomx.github.io/blob/1835fbfc699ab17a6715576670f82f1fd474683c/README.md#L4) — Dependencia de direccionamiento de Pages.
- Conexiones: Ninguna integración comprobada.
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Estado DNS y despliegue no comprobados.

## SYS-PRUEBA-DOMINIO · Prueba de dominio

Ensayo técnico de migración de dominio y acceso

- Tipo: auxiliar. Dominio: Infraestructura. Responsable: Responsable del proceso por confirmar.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: .
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [prueba-dominio/index.html](https://github.com/yodesarrollomx/prueba-dominio/blob/957c6cbe4967753bb2f308b4b47096c2c197d76d/index.html#L156) — Entorno de comprobación de dominio.
- Conexiones: Ninguna integración comprobada.
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: No es tablero de negocio; sus consultas no prueban estado productivo.

## GAS-PORTERO · Portero y Potenciales

Servir el contrato de Portero y Potenciales

- Tipo: apps_script. Dominio: Identidad. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: Publicación API V66 desde V65 reportada por coordinador: adaptador PPP recuperado, siete archivos idénticos, misma URL/scopes/ACL y editor/candidato/versión iguales. GET real Patrimonial aprobado y 166 celdas exactas con Sheets en el caso inspeccionado; geometría pendiente. Vertical y otros casos no acreditados; aceptación final pendiente. Despacho126: V72 comprobada por lectura independiente el 2026-10-09; display_name autorizado y perfiles adultos sin cambiar IDs ni URL. La lectura de metadatos no amplía la aceptación financiera..
- Entidades: acceso, sesion, caso, escenario, track.
- Fuente de verdad: Implementación existente y hojas canónicas. V72 verificada el 2026-10-09 para metadatos autorizados de autones; pruebas de negocio históricas conservan su alcance específico..
- Evidencia: [potenciales-yod/CLAUDE.md](https://github.com/yodesarrollomx/potenciales-yod/blob/4694f7db9a3de4d5415e711d090140e6a2875f01/CLAUDE.md#L35) — Tipo de fuente disponible: ausente; Registro backends-verificados.json: versión activa 51 comprobada por API el 2026-10-01, con misma implementación, URL y permisos; pruebas aisladas de la corrección.; CHG-CONTROL-MAESTRO-001: versión 52; publicación contrastada por API y pruebas HTTP de lectura y rechazo el 2026-10-01. Detalle en control-maestro.md y registro de backends.; CHG-PPP-BACKEND-001: versión53 observada tras actualizar la implementación existente; fuente de editor releída idéntica, configuración conservada y lectura HTTP autorizada de caso/lista conciliada. Activador directo instalado; sin POST de prueba.; Preflight privado de Corcho comunicado por el coordinador: implementación existente V57, editor igual a fuente activa, principal de Dirección y scopes Drive completos ya autorizados. No acredita adapter Corcho desplegado.; Relevo del coordinador confirmado por Dirección el 5-oct: fuente activa/editor V65 idénticos, adaptador Patrimonial ausente y GET sheet-model Patrimonial con error servidor; recuperación #47 propuesta. Detalles y snapshots privados.; Coordinador reporta publicación API V66 desde V65: CAS/readback confirma siete archivos idénticos y sólo Code PPP adaptado; misma URL/scopes/ACL y editor == candidato == versión inmutable V66. GET funcional posterior pendiente; sin POST de pruebas de negocio.; Coordinador reporta GET real Patrimonial V66 aprobado y 166 celdas exactas con Sheets en el caso inspeccionado; dos escenarios conservan IDs y 269 campos, geometría pendiente. Acta privada fuera del repositorio. Vertical y otros casos no acreditados.; V72 verificada en ejecución privada37888901829: HEAD y versión coinciden en hash189630ca1ab4d19c17f54f9e13caacbfb6aa99c44ad34240ad6275d806224d3d; mismos IDs/implementación/URL. display_name separado de avatar.name canónico; no certifica escrituras de negocio.; [yod-portal/docs/arquitectura/ppp-ficha-etapas.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-ficha-etapas.md) — Dirección autoriza ficha común de cinco motores, tablero nativo y reorganización conversada de etapas con Sheets y coherencia por modificación. Propuesta previa a implementación; no acredita publicación ni operación productiva.; [yod-portal/docs/arquitectura/ppp-read-validation.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-read-validation.md) — Recuperación de lectura con campo financiero inactivo explícito; conserva valores y permisos. Implementación local probada, despliegue y recorrido productivo pendientes.; [yod-portal/docs/arquitectura/ppp-presentaciones.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-presentaciones.md) — Dirección autoriza por chat ejecutar generación de presentaciones desde la versión visible del PPP y conservar sus versiones en el registro existente. Contrato registrado antes de implementar; no acredita despliegue ni aceptación de futuros storyboards.; [yod-portal/docs/arquitectura/ppp40-semilla.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp40-semilla.md) — PPP4 incremental: catálogo literal, grafo puro y semilla incompleta versionada dentro del frontend existente. Persistencia propuesta por módulo opt-in en la MISMA implementación GAS y tablas del master. Sin nueva URL, ACL, segundo motor financiero ni datos privados. Seed_id pre-alta es identidad de borrador, no board_case_id; promoción debe preservar vínculo explícito y no se presenta implementada.; CHG-FOLIO-CARTERA-20261113: versión 110 publicada el 2026-11-13 sobre la implementación existente (misma URL), base 109 + Cartera.gs + una línea de doGet (recurso=cartera, sólo lectura). Releída por Drive; GET con sesión de Dirección → ok (19 proyectos, 7 etapas) y con clave falsa → error clave. HermesAccess.gs de otro agente viaja inerte: su línea de ruta se quitó para la versión y se restauró en el editor.; CHG-FOLIO-CARTERA-20261113: versión 111 publicada el 2026-11-13 sobre la implementación existente: acceso-alta escribe la columna «proyectos» de ACCESOS (validada; un folio mal escrito no se guarda), accesos-lista la devuelve y la cartera en blanco sólo abre al equipo (un externo sin tableros internos no ve ninguna). Releída por Drive; GET en vivo: 12 usuarios con el campo, cartera de Dirección 19, clave falsa → clave. HermesAccess.gs sigue fuera de la ruta.; CHG-TU-PALABRA-20261113: versión 112 publicada el 2026-11-13 (16:44 de Hermosillo) por Dirección con un clic en «Implementar», sobre la implementación existente (misma URL): Decisiones.gs y dos líneas de ruta (recurso=decisiones y decision-responder, sólo Dirección). Lo guardado se releyó por Drive (19 archivos). GET en vivo con la sesión de Dirección → ok, abiertas DEC-06, DEC-12, DEC-16, DEC-22 y DEC-23; con clave falsa → clave. HermesAccess.gs sigue fuera de la ruta.; CHG-ATORADOS-LINEA-20261113: versión 113 publicada el 2026-11-13 (17:11 de Hermosillo) por Claude desde el Chrome de Dirección, sobre la implementación existente (misma URL): Atorados.gs, Historial.gs y dos líneas de ruta (recurso=atorados sólo Dirección; recurso=historial recortado como la cartera), sólo lectura. Lo guardado se releyó por Drive (21 archivos). GET en vivo con la sesión de Dirección → atorados 2 (Mando 13 y 14, 4 días); historial 92 registros (Las Quintas 18, Obregón 17, Abasto 13, La Cercada 11, HMO Sur 26, Ruiseñor 3); clave falsa → clave. Panel de historia y lista de atorados vistos en su Chrome con el código del PR. HermesAccess.gs se quitó de la ruta sólo para la versión y se restauró en el editor (huella comprobada por Drive).; CHG-FICHA-PROYECTO-20261114: versión 114 publicada el 2026-11-14 (10:23 de Hermosillo) por Claude desde el Chrome de Dirección, sobre la implementación existente (misma URL): Historial.gs devuelve también los pendientes abiertos con el mismo recorte (al externo sin responsable), sólo lectura. Lo guardado se releyó por Drive (21 archivos); la línea de HermesAccess se quitó sólo para la versión y quedó restaurada (huella comprobada). GET en vivo con la sesión de Dirección: 92 eventos y 66 pendientes abiertos (23 con fecha compromiso); clave falsa → clave. La ficha de Las Quintas se vio en su Chrome con el código del PR y datos reales: siguiente hito con su compromiso, quién lo trae, «Vencido hace 18 días», 19 pendientes y 18 registros..
- Conexiones: CON-001 (GAS-PORTERO → SHEET-PORTERO); CON-019 (SYS-POTENCIALES → GAS-PORTERO); CON-020 (SYS-TRACK → GAS-PORTERO); CON-044 (SYS-YOD-OS → GAS-PORTERO); CON-045 (SYS-TAREAS → GAS-PORTERO); CON-046 (SYS-FLUJO → GAS-PORTERO); CON-047 (SYS-DESPACHO → GAS-PORTERO); CON-048 (SYS-INTERIORES → GAS-PORTERO); CON-049 (SYS-MARKETING → GAS-PORTERO); CON-050 (SYS-MIRAMAR → GAS-PORTERO); CON-051 (SYS-OBRA → GAS-PORTERO); CON-054 (GAS-PORTERO → SYS-YOD-OS); CON-071 (SYS-INVERSION → GAS-PORTERO); CON-085 (GAS-SALA → GAS-PORTERO); CON-PPP-MODELO (GAS-PORTERO → SHEET-PPP-MODELOS); CON-PPP-AUDITORIA (GAS-PORTERO → SYS-CONTROL); CON-AUTH-FLUJO (GAS-FLUJO → GAS-PORTERO); CON-AUTH-CRM (GAS-CRM → GAS-PORTERO); CON-AUTH-OBRA (GAS-OBRA → GAS-PORTERO); CON-DESPACHO-CORCHO-PORTERO (SYS-DESPACHO → GAS-PORTERO); CON-PORTERO-CORCHO-STORE (GAS-PORTERO → STORE-DESPACHO-CORCHO); CON-PORTERO-CORCHO-DRIVE (GAS-PORTERO → EXT-DRIVE); CON-MOTOR-PORTERO (SVC-AUTON-CLOUD → GAS-PORTERO); CON-BROKER-PREEVALUATION (SYS-INVERSION → GAS-PORTERO); CON-BANDEJA-PORTERO (GAS-BANDEJA-NUBE → GAS-PORTERO); CON-BROKERS-PPP-SAVED (SYS-INVERSION → GAS-PORTERO); CON-PPP-ETAPAS-ESCRITURA (SYS-POTENCIALES → GAS-PORTERO); CON-PPP2-PORTERO (GAS-PPP2 → GAS-PORTERO).
- Mejoras: PPP · Unificar tablero y fórmulas de potencial en Sheets; VOLUMENESCANONICOS · Volúmenes nativos en todos los PPP verticales y mixtos; PPPPRESENTACIONES · Generar y versionar presentaciones desde el PPP visible.
- Pendientes: La revisión acotada no certifica todas las operaciones de negocio ni sustituye la aceptación con usuarios reales.; Las cachés de consumidores ajenos a esta entrega pueden conservar permisos temporalmente; revisarlos al continuar cada tablero..

## SHEET-PORTERO · Datos de Portero y Potenciales

Almacenar registros del dominio identidad

- Tipo: google_sheets. Dominio: Identidad. Responsable: Dueño del dato por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: acceso, sesion, caso, escenario, track.
- Fuente de verdad: Almacén lógico Google Sheets; correspondencia con archivo vivo por verificar.
- Evidencia: Integración pendiente de verificar; [yod-portal/docs/arquitectura/ppp-ficha-etapas.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-ficha-etapas.md) — Dirección autoriza ficha común de cinco motores, tablero nativo y reorganización conversada de etapas con Sheets y coherencia por modificación. Propuesta previa a implementación; no acredita publicación ni operación productiva.; [yod-portal/docs/arquitectura/ppp40-semilla.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp40-semilla.md) — PPP4 incremental: catálogo literal, grafo puro y semilla incompleta versionada dentro del frontend existente. Persistencia propuesta por módulo opt-in en la MISMA implementación GAS y tablas del master. Sin nueva URL, ACL, segundo motor financiero ni datos privados. Seed_id pre-alta es identidad de borrador, no board_case_id; promoción debe preservar vínculo explícito y no se presenta implementada..
- Conexiones: CON-001 (GAS-PORTERO → SHEET-PORTERO); CON-PPP-REGISTRO (SHEET-PORTERO → SHEET-PPP-MODELOS).
- Mejoras: PPP · Unificar tablero y fórmulas de potencial en Sheets; VOLUMENESCANONICOS · Volúmenes nativos en todos los PPP verticales y mixtos.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados.

## GAS-CATALOGO · Catálogo del OS

Servir el contrato de Catálogo del OS

- Tipo: apps_script. Dominio: Gobierno. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: Versión 10 publicada en la implementación existente; fuente inmutable y configuración comprobadas por API. Salud y rechazos sin credencial comprobados por HTTP. Autorización y recuperación probadas con registros sintéticos; no se ejecutaron escrituras operativas ni un recorrido autenticado real..
- Entidades: sistema, portal.
- Fuente de verdad: Fuente de la versión activa de Apps Script contrastada con el endpoint del cliente; las hojas siguen siendo fuente de datos operativos..
- Evidencia: [yod-portal/CLAUDE.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/CLAUDE.md#L103) — Tipo de fuente disponible: ausente; Registro backends-verificados.json: versión activa 9 comprobada por API el 2026-10-01, con misma implementación, URL y permisos; pruebas aisladas de la corrección.; CHG-CONTROL-MAESTRO-001: versión 10; publicación contrastada por API y pruebas HTTP de lectura y rechazo el 2026-10-01. Detalle en control-maestro.md y registro de backends..
- Conexiones: CON-002 (GAS-CATALOGO → SHEET-CATALOGO); CON-072 (SYS-TRACK → GAS-CATALOGO).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: La revisión acotada no certifica todas las operaciones de negocio ni sustituye la aceptación con usuarios reales.; Las cachés de consumidores ajenos a esta entrega pueden conservar permisos temporalmente; revisarlos al continuar cada tablero.; Las escrituras y auditoría entre libros no son una transacción; un fallo parcial exige revisión sin reintento automático..

## SHEET-CATALOGO · Datos de Catálogo del OS

Almacenar registros del dominio gobierno

- Tipo: google_sheets. Dominio: Gobierno. Responsable: Dueño del dato por confirmar.
- Evidencia: ejecucion. Producción: Metadatos, catálogo, registro y configuración de permisos contrastados el 2026-10-01 mediante lecturas acotadas. Sin escrituras, migraciones ni exportación de identidades..
- Entidades: Sistemas, Portal, Track, Proyectos, Personas, Roles, Accesos, Dependencias institucionales, Permisos, Documentos, Tareas, Hitos, Reglas, Bitácora.
- Fuente de verdad: Almacén lógico Google Sheets; correspondencia con archivo vivo por verificar.
- Evidencia: Integración pendiente de verificar; Metadatos y encabezados leídos mediante conector autorizado el 2026-09-30. Identificadores y registros reales omitidos de la versión pública..
- Conexiones: CON-002 (GAS-CATALOGO → SHEET-CATALOGO).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Despacho sigue ausente del registro vivo; su respaldo técnico se conserva.; SYS-PORTAL y SYS-YOD-OS mantienen sus identificadores; el alias no se migró.; El catálogo de roles no concede derechos por sí solo: se aplican los recursos y banderas explícitas de Accesos..

## GAS-OPERACION · Operación y tareas

Servir el contrato de Operación y tareas

- Tipo: apps_script. Dominio: Operación. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: Fuente activa inspeccionada y respaldada el12-oct-2026; puente de entregas propuesto y publicación pendiente..
- Entidades: tarea, comentario.
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [board-aurum/apps-script/portero-auth.gs](https://github.com/yodesarrollomx/board-aurum/blob/096550e5647a63048450b9be848be71901a32a3a/apps-script/portero-auth.gs#L63) — Tipo de fuente disponible: fragmento_autenticacion; Lectura API de fuente y versión activa con hashes y respaldos privados; ningún cambio de datos..
- Conexiones: CON-003 (GAS-OPERACION → SHEET-OPERACION); CON-016 (SYS-DESPACHO → GAS-OPERACION); CON-017 (SYS-TAREAS → GAS-OPERACION); CON-055 (GAS-OPERACION → SYS-YOD-OS); CON-DESPACHO-CORCHO-STORE (GAS-OPERACION → STORE-DESPACHO-CORCHO).
- Mejoras: Conservar y verificar alcance antes de ampliar.

## SHEET-OPERACION · Datos de Operación y tareas

Almacenar registros del dominio operacion

- Tipo: google_sheets. Dominio: Operación. Responsable: Dueño del dato por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: tarea, comentario.
- Fuente de verdad: Almacén lógico Google Sheets; correspondencia con archivo vivo por verificar.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-003 (GAS-OPERACION → SHEET-OPERACION); CON-BANDEJA-TAREAS (GAS-BANDEJA-NUBE → SHEET-OPERACION).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados.

## GAS-FLUJO · Tesorería

Servir el contrato de Tesorería

- Tipo: apps_script. Dominio: Finanzas. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: Versión 15 desplegada en la implementación existente y fuente contrastada por API. Correcciones acotadas probadas con dobles; recorrido real de negocio por rol pendiente..
- Entidades: bolsa, movimiento, pago_planificado, ingreso_esperado, historial.
- Fuente de verdad: Fuente de la versión activa de Apps Script contrastada con el endpoint del cliente; las hojas siguen siendo fuente de datos operativos..
- Evidencia: [board-flujo-yod/apps-script/portero-auth.gs](https://github.com/yodesarrollomx/board-flujo-yod/blob/ef2e6e1fade1b515d10af239bc60519417d906c4/apps-script/portero-auth.gs#L36) — Tipo de fuente disponible: fragmento_autenticacion; Registro backends-verificados.json: versión activa 15 comprobada por API el 2026-10-01, con misma implementación, URL y permisos; pruebas aisladas de la corrección..
- Conexiones: CON-004 (GAS-FLUJO → SHEET-FLUJO); CON-018 (SYS-FLUJO → GAS-FLUJO); CON-AUTH-FLUJO (GAS-FLUJO → GAS-PORTERO).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Quedan reglas de autorización y recorridos de negocio por comprobar; las pruebas aisladas no acreditan todos los permisos en producción.; La idempotencia completa de pagos y la recuperación de fallos entre escrituras requieren persistencia y adaptación del cliente; no forman parte de esta corrección acotada..

## SHEET-FLUJO · Datos de Tesorería

Almacenar registros del dominio finanzas

- Tipo: google_sheets. Dominio: Finanzas. Responsable: Dueño del dato por confirmar.
- Evidencia: ejecucion. Producción: Lectura directa de estructura en Sheets el 2026-09-30; no certifica backend.
- Entidades: bolsa, movimiento, pago_planificado, ingreso_esperado, historial.
- Fuente de verdad: Almacén lógico Google Sheets; correspondencia con archivo vivo por verificar.
- Evidencia: Integración pendiente de verificar; Metadatos y encabezados leídos mediante conector autorizado el 2026-09-30. Identificadores y registros reales omitidos de la versión pública..
- Conexiones: CON-004 (GAS-FLUJO → SHEET-FLUJO).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados; Comprobaciones de integridad de datos requieren reconciliación privada antes de cualquier corrección; Zona horaria del libro difiere de la del Control Maestro; evaluar efecto en fechas límite antes de modificarla.

## GAS-MARKETING · Métricas y CRM de captación

Servir el contrato de Métricas y CRM de captación

- Tipo: apps_script. Dominio: Ventas. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: lead, gasto, actividad.
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [aurum-board/apps-script/portero-auth.gs](https://github.com/yodesarrollomx/aurum-board/blob/ed41c34892aa8554b9599f0f50f325bb7b1d4deb/apps-script/portero-auth.gs#L43) — Tipo de fuente disponible: fragmento_autenticacion.
- Conexiones: CON-005 (GAS-MARKETING → SHEET-MARKETING); CON-021 (SYS-MARKETING → GAS-MARKETING).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Código desplegado y permisos reales no contrastados.

## SHEET-MARKETING · Datos de Métricas y CRM de captación

Almacenar registros del dominio ventas

- Tipo: google_sheets. Dominio: Ventas. Responsable: Dueño del dato por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: lead, gasto, actividad.
- Fuente de verdad: Almacén lógico Google Sheets; correspondencia con archivo vivo por verificar.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-005 (GAS-MARKETING → SHEET-MARKETING).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados.

## GAS-PLAN-POTENCIAL · Captación de Plan Potencial

Servir el contrato de Captación de Plan Potencial

- Tipo: apps_script. Dominio: Ventas. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: Versión 16 obtenida por API y vinculada al endpoint del cliente. Operaciones de negocio y roles no probados..
- Entidades: lead, actividad, cita.
- Fuente de verdad: Fuente de la versión activa de Apps Script contrastada con el endpoint del cliente; las hojas siguen siendo fuente de datos operativos..
- Evidencia: [plan-potencial/CLAUDE.md](https://github.com/yodesarrollomx/plan-potencial/blob/78e616f858ad593f16891d2f5158cd46d5617bc2/CLAUDE.md#L95) — Tipo de fuente disponible: ausente; Registro backends-verificados.json: Fuente de versión activa 16 obtenida y contrastada por API el 2026-09-30; identidad por coincidencia exacta de implementación con el cliente..
- Conexiones: CON-006 (GAS-PLAN-POTENCIAL → SHEET-PLAN-POTENCIAL); CON-022 (SYS-MARKETING → GAS-PLAN-POTENCIAL); CON-023 (SYS-PLAN-POTENCIAL → GAS-PLAN-POTENCIAL); CON-052 (GAS-PLAN-POTENCIAL → SYS-YOD-OS); CON-059 (GAS-PLAN-POTENCIAL → EXT-CALENDAR); CON-076 (GAS-PLAN-POTENCIAL → SYS-MARKETING); CON-INVESTOR-STORY-TEXTS (SYS-INVERSION → GAS-PLAN-POTENCIAL).
- Mejoras: INV · Presentación pública para inversionistas desde Masterbrokers.
- Pendientes: Permisos por operación y recorridos por rol pendientes de prueba.

## SHEET-PLAN-POTENCIAL · Datos de Captación de Plan Potencial

Almacenar registros del dominio ventas

- Tipo: google_sheets. Dominio: Ventas. Responsable: Dueño del dato por confirmar.
- Evidencia: ejecucion. Producción: Permiso lector de la cuenta de servicio y ejecución cloud verificados: sólo columnas contractuales; no crear/modificar leads. Calidad del resto de columnas y código del backend original pendientes..
- Entidades: lead, actividad, cita.
- Fuente de verdad: Hoja canónica contrastada mediante metadatos, encabezados y valores acotados; identidad técnica sólo en configuración privada..
- Evidencia: Integración pendiente de verificar; Metadatos y encabezados de LEADS - POTENCIAL contrastados con documentación y lecturas autorizadas acotadas el11-oct-2026. Datos y ID físico omitidos del atlas; autoridad del runtime de servicio pendiente.; [sala-edicion/nube/plan_agregados.py](https://github.com/yodesarrollomx/sala-edicion/blob/a3b6c7053b3cd26333dd06878e74bb666288ce51/nube/plan_agregados.py) — PR266/267/268 integrados. Run 38156397507 success: cuenta de servicio existente con permiso lector, consulta autenticada GViz sólo cuando Sheets API está deshabilitada, columnas permitidas, exclusión de prueba y publicación verificada. Fuente no modificada..
- Conexiones: CON-006 (GAS-PLAN-POTENCIAL → SHEET-PLAN-POTENCIAL); CON-PLAN-SHEETS-ONLINE (SHEET-PLAN-POTENCIAL → SYS-SALA).
- Mejoras: INV · Presentación pública para inversionistas desde Masterbrokers.
- Pendientes: Verificación limitada a columnas contractuales; no acredita calidad de campos privados no leídos ni confirmación independiente de Calendar..

## GAS-CROKISS · Guardado de planos

Servir el contrato de Guardado de planos

- Tipo: apps_script. Dominio: Ventas. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: plano, evento, historial.
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [crokiss/Code.gs](https://github.com/yodesarrollomx/crokiss/blob/3d440a21a6902fcefe79a124a804963613d5a31f/Code.gs#L234) — Tipo de fuente disponible: fuente_repositorio_despliegue_no_verificado.
- Conexiones: CON-007 (GAS-CROKISS → SHEET-CROKISS); CON-024 (SYS-CROKISS → GAS-CROKISS).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Código desplegado y permisos reales no contrastados.

## SHEET-CROKISS · Datos de Guardado de planos

Almacenar registros del dominio ventas

- Tipo: google_sheets. Dominio: Ventas. Responsable: Dueño del dato por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: plano, evento, historial.
- Fuente de verdad: Almacén lógico Google Sheets; correspondencia con archivo vivo por verificar.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-007 (GAS-CROKISS → SHEET-CROKISS).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados.

## GAS-CODES · Portal de codesarrolladores

Servir el contrato de Portal de codesarrolladores

- Tipo: apps_script. Dominio: Ventas. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: Versión 40 obtenida por API y vinculada al endpoint del cliente. Operaciones de negocio y roles no probados..
- Entidades: inversion, aportacion, documento, referido.
- Fuente de verdad: Fuente de la versión activa de Apps Script contrastada con el endpoint del cliente; las hojas siguen siendo fuente de datos operativos..
- Evidencia: [Co-desarrolladores-Yod/apps_script/Código.js](https://github.com/yodesarrollomx/Co-desarrolladores-Yod/blob/f15154f784f204b60946985524e83a2539f40732/apps_script/C%C3%B3digo.js#L517) — Tipo de fuente disponible: fuente_repositorio_despliegue_no_verificado; Registro backends-verificados.json: Fuente de versión activa 40 obtenida y contrastada por API el 2026-09-30; identidad por coincidencia exacta de implementación con el cliente..
- Conexiones: CON-008 (GAS-CODES → SHEET-CODES); CON-025 (SYS-CODES-PORTAL → GAS-CODES); CON-056 (GAS-CODES → SYS-YOD-OS); CON-062 (GAS-CODES → EXT-DRIVE).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Permisos por operación y recorridos por rol pendientes de prueba; Autenticación propia por rol; token Portero no equivale a credencial administrativa; resumenPublico no aparece entre acciones versionadas; parche/despliegue pendiente de contraste.

## SHEET-CODES · Datos de Portal de codesarrolladores

Almacenar registros del dominio ventas

- Tipo: google_sheets. Dominio: Ventas. Responsable: Dueño del dato por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: inversion, aportacion, documento, referido.
- Fuente de verdad: Almacén lógico Google Sheets; correspondencia con archivo vivo por verificar.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-008 (GAS-CODES → SHEET-CODES).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados.

## GAS-MIRAMAR · Miramar

Servir el contrato de Miramar

- Tipo: apps_script. Dominio: Proyectos. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: tramite, hito, lote, costo.
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [real-miramar-board/apps-script/portero-auth.gs](https://github.com/yodesarrollomx/real-miramar-board/blob/a46e513548ceb188fb631bd123ef9f682eff95bf/apps-script/portero-auth.gs#L48) — Tipo de fuente disponible: fragmento_autenticacion.
- Conexiones: CON-009 (GAS-MIRAMAR → SHEET-MIRAMAR); CON-026 (SYS-MIRAMAR → GAS-MIRAMAR); CON-053 (GAS-MIRAMAR → SYS-YOD-OS).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Código desplegado y permisos reales no contrastados.

## SHEET-MIRAMAR · Datos de Miramar

Almacenar registros del dominio proyectos

- Tipo: google_sheets. Dominio: Proyectos. Responsable: Dueño del dato por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: tramite, hito, lote, costo.
- Fuente de verdad: Almacén lógico Google Sheets; correspondencia con archivo vivo por verificar.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-009 (GAS-MIRAMAR → SHEET-MIRAMAR).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados.

## GAS-INTERIORES · Interiores

Servir el contrato de Interiores

- Tipo: apps_script. Dominio: Proyectos. Responsable: Responsable técnico del backend.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: espacio, producto, proyecto, historial.
- Fuente de verdad: Fuente de GitHub; despliegue y datos reales por verificar.
- Evidencia: [interiores-aurum/CLAUDE.md](https://github.com/yodesarrollomx/interiores-aurum/blob/6722c50b504c2f326d29d187605b2ad126e7ce17/CLAUDE.md#L33) — Tipo de fuente disponible: ausente.
- Conexiones: CON-010 (GAS-INTERIORES → SHEET-INTERIORES); CON-027 (SYS-INTERIORES → GAS-INTERIORES).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Código desplegado y permisos reales no contrastados.

## SHEET-INTERIORES · Datos de Interiores

Almacenar registros del dominio proyectos

- Tipo: google_sheets. Dominio: Proyectos. Responsable: Dueño del dato por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: espacio, producto, proyecto, historial.
- Fuente de verdad: Almacén lógico Google Sheets; correspondencia con archivo vivo por verificar.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-010 (GAS-INTERIORES → SHEET-INTERIORES).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados.

## GAS-ALQUIMIA · Registro del grupo

Servir el contrato de Registro del grupo

- Tipo: apps_script. Dominio: Proyectos. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: Versión 26 obtenida por API y vinculada al endpoint del cliente. Operaciones de negocio y roles no probados..
- Entidades: proyecto, tramite, hito.
- Fuente de verdad: Fuente de la versión activa de Apps Script contrastada con el endpoint del cliente; las hojas siguen siendo fuente de datos operativos..
- Evidencia: [alquimia-urbana/CLAUDE.md](https://github.com/yodesarrollomx/alquimia-urbana/blob/bf295e2970ad008e58fa3f216a8cfc14353cf7e8/CLAUDE.md#L63) — Tipo de fuente disponible: ausente; Registro backends-verificados.json: Fuente de versión activa 26 obtenida y contrastada por API el 2026-09-30; identidad por coincidencia exacta de implementación con el cliente..
- Conexiones: CON-011 (GAS-ALQUIMIA → SHEET-ALQUIMIA); CON-028 (SYS-ALQUIMIA → GAS-ALQUIMIA).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Permisos por operación y recorridos por rol pendientes de prueba.

## SHEET-ALQUIMIA · Datos de Registro del grupo

Almacenar registros del dominio proyectos

- Tipo: google_sheets. Dominio: Proyectos. Responsable: Dueño del dato por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: proyecto, tramite, hito.
- Fuente de verdad: Almacén lógico Google Sheets; correspondencia con archivo vivo por verificar.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-011 (GAS-ALQUIMIA → SHEET-ALQUIMIA).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados.

## GAS-OBRA · Motor de obra

Servir el contrato de Motor de obra

- Tipo: apps_script. Dominio: Obra. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: Versión 16 obtenida por API y vinculada al endpoint del cliente. Operaciones de negocio y roles no probados..
- Entidades: concepto, avance, rol.
- Fuente de verdad: Fuente de la versión activa de Apps Script contrastada con el endpoint del cliente; las hojas siguen siendo fuente de datos operativos..
- Evidencia: [yod-portal/obra.html](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/obra.html#L259) — Tipo de fuente disponible: ausente; Registro backends-verificados.json: Fuente de versión activa 16 obtenida y contrastada por API el 2026-09-30; identidad por coincidencia exacta de implementación con el cliente..
- Conexiones: CON-012 (GAS-OBRA → SHEET-OBRA); CON-029 (SYS-OBRA → GAS-OBRA); CON-057 (GAS-OBRA → SYS-YOD-OS); CON-058 (GAS-OBRA-CLIENTE → GAS-OBRA); CON-AUTH-OBRA (GAS-OBRA → GAS-PORTERO); CON-FLUJO-OBRA (SYS-FLUJO → GAS-OBRA).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Permisos por operación y recorridos por rol pendientes de prueba.

## SHEET-OBRA · Datos de Motor de obra

Almacenar registros del dominio obra

- Tipo: google_sheets. Dominio: Obra. Responsable: Dueño del dato por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: concepto, avance, rol.
- Fuente de verdad: Almacén lógico Google Sheets; correspondencia con archivo vivo por verificar.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-012 (GAS-OBRA → SHEET-OBRA).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados.

## GAS-OBRA-CLIENTE · Módulo cliente de obra

Servir el contrato de Módulo cliente de obra

- Tipo: apps_script. Dominio: Obra. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: Versión 2 activa verificada por API. Diez pruebas aisladas con esquema real; operaciones de negocio en producción no ejecutadas..
- Entidades: pago, gasto, cliente_unidad.
- Fuente de verdad: Fuente de Apps Script versión 2 y libro vinculado con encabezados verificados; las hojas conservan los datos operativos..
- Evidencia: [yod-portal/obra-app/motor/ObraCliente.gs](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/obra-app/motor/ObraCliente.gs#L175) — Tipo de fuente disponible: fuente_repositorio_despliegue_no_verificado; Registro backends-verificados.json: Versión activa 2 contrastada con la implementación existente y el cliente; siete esquemas reales verificados y diez pruebas sintéticas aprobadas..
- Conexiones: CON-013 (GAS-OBRA-CLIENTE → SHEET-OBRA-CLIENTE); CON-030 (SYS-OBRA-CLIENTE → GAS-OBRA-CLIENTE); CON-058 (GAS-OBRA-CLIENTE → GAS-OBRA).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Permisos por operación y recorridos por rol pendientes de prueba.

## SHEET-OBRA-CLIENTE · Datos de Módulo cliente de obra

Almacenar registros del dominio obra

- Tipo: google_sheets. Dominio: Obra. Responsable: Dueño del dato por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: pago, gasto, cliente_unidad.
- Fuente de verdad: Almacén lógico Google Sheets; correspondencia con archivo vivo por verificar.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-013 (GAS-OBRA-CLIENTE → SHEET-OBRA-CLIENTE).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados.

## GAS-SALA · Sala de Edición

Servir el contrato de Sala de Edición

- Tipo: apps_script. Dominio: Ventas. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: GET cola y POST cola/op:estado sólo para evidencia técnica de dos voces originales comprobados el11-oct-2026; conservación de campos y acuse real. Fuente/editor, versión completa, otras funciones, disparadores y correo no acreditados por esta comprobación..
- Entidades: propuesta, decision, produccion.
- Fuente de verdad: gas/Code.gs es fuente versionada; no se comprobó igualdad con versión desplegada.
- Evidencia: [sala-edicion/gas/Code.gs](https://github.com/yodesarrollomx/sala-edicion/blob/dd62430eda613b73b703a3b9052214cbdd432ea7/gas/Code.gs#L713) — Tipo de fuente disponible: fuente_repositorio_despliegue_no_verificado; [sala-edicion/gas/Code.gs](https://github.com/yodesarrollomx/sala-edicion/blob/dd62430eda613b73b703a3b9052214cbdd432ea7/gas/Code.gs#L962) — Ruta de decisión editorial en el backend versionado; [sala-edicion/gas/Code.gs](https://github.com/yodesarrollomx/sala-edicion/blob/dd62430eda613b73b703a3b9052214cbdd432ea7/gas/Code.gs#L27) — Esquemas de tablas de Sala; [sala-edicion/nube/medios_reconexion.py](https://github.com/yodesarrollomx/sala-edicion/blob/159d932cd81c2d2c3fda31a862ea60fc0b3ae667/nube/medios_reconexion.py) — PR269 integrado. Run38159239581 success: dos voces originales recuperadas verificadas por MD5/SHA256/tamaño y dos referencias técnicas de COLA actualizadas y leídas de vuelta. Todos los campos operativos/aprobaciones conservados; acuse privado subido y releído byte exacto.; Ampliación técnica autorizada por Dirección en la conversación actual: recuperación de transporte, publicación acumulativa, correo trazable y conciliación de chinches. Registro previo; la fuente no acredita despliegue. Registro local: docs/arquitectura/sala-nube-20261015.md.; [yod-portal/docs/arquitectura/ppp-presentaciones.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-presentaciones.md) — Dirección autoriza por chat ejecutar generación de presentaciones desde la versión visible del PPP y conservar sus versiones en el registro existente. Contrato registrado antes de implementar; no acredita despliegue ni aceptación de futuros storyboards..
- Conexiones: CON-014 (GAS-SALA → SHEET-SALA); CON-031 (SYS-SALA → GAS-SALA); CON-080 (SVC-SALA-PRODUCTOR → GAS-SALA); CON-082 (SVC-SALA-EJECUTOR → GAS-SALA); CON-085 (GAS-SALA → GAS-PORTERO); CON-086 (GAS-SALA → GAS-PORTERO-RESPALDO); CON-SALA-RECONEXION-MEDIOS (SVC-SALA-EJECUTOR → GAS-SALA); CON-SALA-CORREO-ONLINE (GAS-SALA → EXT-GMAIL); CON-PRESENTACIONES-REGISTRO (SVC-AUTON-CLOUD → GAS-SALA); CON-PPP-PRESENTACIONES-LISTA (SYS-POTENCIALES → GAS-SALA); CON-MD-PRESENTACIONES-PPP (SYS-INVERSION → GAS-SALA).
- Mejoras: PPPPRESENTACIONES · Generar y versionar presentaciones desde el PPP visible.
- Pendientes: Código desplegado y permisos reales no contrastados.

## SHEET-SALA · Datos de Sala de Edición

Almacenar registros del dominio ventas

- Tipo: google_sheets. Dominio: Ventas. Responsable: Editores y producción.
- Evidencia: declarado. Producción: Lectura/conciliación de evidencia en dos trabajos existentes de COLA comprobadas vía backend autorizado. Sin fila nueva, estado o decisión cambiada. Identidad física/otras hojas y backend original por verificar..
- Entidades: propuesta, decision, pieza, version, produccion, regla, motor, cola, historial.
- Fuente de verdad: Google Sheets de Sala; identidad física y valores vivos no inspeccionados.
- Evidencia: Integración pendiente de verificar; [sala-edicion/nube/medios_reconexion.py](https://github.com/yodesarrollomx/sala-edicion/blob/159d932cd81c2d2c3fda31a862ea60fc0b3ae667/nube/medios_reconexion.py) — PR269 integrado. Run38159239581 success: dos voces originales recuperadas verificadas por MD5/SHA256/tamaño y dos referencias técnicas de COLA actualizadas y leídas de vuelta. Todos los campos operativos/aprobaciones conservados; acuse privado subido y releído byte exacto.; [yod-portal/docs/arquitectura/ppp-presentaciones.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-presentaciones.md) — Dirección autoriza por chat ejecutar generación de presentaciones desde la versión visible del PPP y conservar sus versiones en el registro existente. Contrato registrado antes de implementar; no acredita despliegue ni aceptación de futuros storyboards..
- Conexiones: CON-014 (GAS-SALA → SHEET-SALA).
- Mejoras: PPPPRESENTACIONES · Generar y versionar presentaciones desde el PPP visible.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados.

## GAS-EMD · Evaluación privada

Servir el contrato de Evaluación privada

- Tipo: apps_script. Dominio: Personas. Responsable: Responsable técnico del backend.
- Evidencia: codigo. Producción: Código del editor conciliado; versión publicada, propiedades y activación de cada ruta pendientes de recibo independiente.
- Entidades: evaluacion, revision, contacto_preparado, miembro_oficina, lote_invitaciones, recibo_correo.
- Fuente de verdad: Sistema privado; detalle técnico restringido.
- Evidencia: Integración pendiente de verificar; OfficeAccess incorpora administración de acceso, recuperación y avisos por MailApp. Fuente del editor leída el 4-dic-2026; detalle y recibo conservados en el expediente privado. Acredita código presente, no versión publicada ni activación.; OfficePilot contiene vinculación de piloto, participante y convocatoria. Fuente del editor leída el 4-dic-2026; detalle y recibo conservados en el expediente privado. Acredita código presente, no versión publicada ni activación.; RosterInvitations contiene revisión, lotes, recibos y adaptadores de correo Google y Microsoft opcional. Fuente del editor leída el 4-dic-2026; detalle y recibo conservados en el expediente privado. Acredita código presente, no versión publicada ni activación.; Manifest observado declara script.send_mail y script.external_request además de scopes previos; no se verificó su consentimiento efectivo..
- Conexiones: CON-015 (GAS-EMD → SHEET-EMD); CON-032 (SYS-EMD → GAS-EMD); CON-EMD-PROFILES-DRIVE (GAS-EMD → EXT-DRIVE); CON-EMD-CONTINUOUS-BACKUP (GAS-EMD → EXT-DRIVE); CON-EMD-MAILAPP (GAS-EMD → EXT-GOOGLE-MAIL); CON-EMD-GMAIL-OAUTH (GAS-EMD → EXT-GMAIL); CON-EMD-GRAPH-OPTIONAL (GAS-EMD → EXT-MICROSOFT-GRAPH).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Fuente del editor y manifest no acreditan versión publicada, consentimiento, remitente habilitado ni entrega de correo; OfficeAccess, OfficePilot y RosterInvitations son módulos del backend existente; no constituyen otro despliegue.

## SHEET-EMD · Datos de Evaluación privada

Almacenar registros del dominio personas

- Tipo: google_sheets. Dominio: Personas. Responsable: Dueño del dato por confirmar.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: evaluacion, revision, contacto_preparado, miembro_oficina, lote_invitaciones, recibo_correo, apertura_invitacion.
- Fuente de verdad: Sistema privado; detalle técnico restringido.
- Evidencia: Integración pendiente de verificar; La fuente contempla registros privados de directorio, lotes, recibos y aperturas; no se inspeccionaron contenidos personales para este atlas. Fuente del editor leída el 4-dic-2026; detalle y recibo conservados en el expediente privado. Acredita código presente, no versión publicada ni activación..
- Conexiones: CON-015 (GAS-EMD → SHEET-EMD).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Esquema y calidad de datos vivos no inspeccionados.

## EXT-DRIVE · Google Drive

Dependencia externa de procesos YOD OS

- Tipo: servicio_externo. Dominio: Infraestructura. Responsable: Responsable del proceso por confirmar.
- Evidencia: pendiente. Producción: No verificado en despliegue.
- Entidades: .
- Fuente de verdad: Datos del servicio externo; no inspeccionados.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-062 (GAS-CODES → EXT-DRIVE); CON-084 (SVC-SALA-EJECUTOR → EXT-DRIVE); CON-EMD-PROFILES-DRIVE (GAS-EMD → EXT-DRIVE); CON-PORTERO-CORCHO-DRIVE (GAS-PORTERO → EXT-DRIVE); CON-MOTOR-DRIVE (SVC-AUTON-CLOUD → EXT-DRIVE); CON-EMD-CONTINUOUS-BACKUP (GAS-EMD → EXT-DRIVE); CON-PPP2-DRIVE (GAS-PPP2 → EXT-DRIVE).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Estado y permisos no comprobados.

## EXT-CALENDAR · Google Calendar

Dependencia externa de procesos YOD OS

- Tipo: servicio_externo. Dominio: Infraestructura. Responsable: Responsable del proceso por confirmar.
- Evidencia: pendiente. Producción: No verificado en despliegue.
- Entidades: .
- Fuente de verdad: Datos del servicio externo; no inspeccionados.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-059 (GAS-PLAN-POTENCIAL → EXT-CALENDAR).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Estado y permisos no comprobados.

## EXT-META · Meta

Dependencia externa de procesos YOD OS

- Tipo: servicio_externo. Dominio: Infraestructura. Responsable: Responsable del proceso por confirmar.
- Evidencia: pendiente. Producción: No verificado en despliegue.
- Entidades: .
- Fuente de verdad: Datos del servicio externo; no inspeccionados.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-060 (EXT-META → SYS-MARKETING).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Estado y permisos no comprobados.

## EXT-GMAIL · Gmail

Dependencia externa de procesos YOD OS

- Tipo: servicio_externo. Dominio: Infraestructura. Responsable: Responsable del proceso por confirmar.
- Evidencia: pendiente. Producción: No verificado en despliegue.
- Entidades: .
- Fuente de verdad: Datos del servicio externo; no inspeccionados.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-061 (SYS-DESPACHO → EXT-GMAIL); CON-SALA-CORREO-ONLINE (GAS-SALA → EXT-GMAIL); CON-BANDEJA-GMAIL (GAS-BANDEJA-NUBE → EXT-GMAIL); CON-EMD-GMAIL-OAUTH (GAS-EMD → EXT-GMAIL).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Estado y permisos no comprobados.

## EXT-ACTIONS · GitHub Actions

Dependencia externa de procesos YOD OS

- Tipo: servicio_externo. Dominio: Infraestructura. Responsable: Responsable del proceso por confirmar.
- Evidencia: pendiente. Producción: No verificado en despliegue.
- Entidades: .
- Fuente de verdad: Datos del servicio externo; no inspeccionados.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-063 (SYS-SALA → EXT-ACTIONS); CON-079 (EXT-ACTIONS → SVC-SALA-PRODUCTOR); CON-081 (EXT-ACTIONS → SVC-SALA-EJECUTOR); CON-PUBLICADOR-IDENTIDAD (EXT-ACTIONS → EXT-GITHUB-PUBLISHER-APP); CON-SALA-SNAPSHOT-ONLINE (SYS-SALA → EXT-ACTIONS); CON-MARKETING-DATOS-ONLINE (SYS-MARKETING → EXT-ACTIONS); CON-SALA-CIERRE-ONLINE (SVC-SALA-EJECUTOR → EXT-ACTIONS); CON-SALUD-ACTIONS (SYS-CONTROL → EXT-ACTIONS); CON-HORARIOS-ACTIONS (SVC-HORARIOS-CLOUD → EXT-ACTIONS); CON-SALA-MEDIOS-PUBLICOS (SYS-SALA → EXT-ACTIONS); CON-GRAFO-ACTIONS (SYS-CONTROL → EXT-ACTIONS); CON-GRAFO-IA (EXT-ACTIONS → EXT-OPENAI); CON-GRAFO-IA-CLAUDE (EXT-ACTIONS → EXT-ANTHROPIC); CON-GRAFO-APP (EXT-ACTIONS → EXT-GRAFO-APP).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Estado y permisos no comprobados.

## GAS-CRM · CRM comercial

Servir leads y etapas del CRM al tablero cenital

- Tipo: apps_script. Dominio: Ventas. Responsable: Responsable técnico.
- Evidencia: codigo. Producción: Versión 20 desplegada en la implementación existente y fuente contrastada por API. Correcciones acotadas probadas con dobles; recorrido real de negocio por rol pendiente. Salud técnica pública comprobada por HTTP 200 sin datos de negocio..
- Entidades: lead, etapa, seguimiento.
- Fuente de verdad: Fuente de la versión activa de Apps Script contrastada con el endpoint del cliente; las hojas siguen siendo fuente de datos operativos..
- Evidencia: [yod-portal/tablero.html](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/tablero.html#L1800) — Endpoint específico del CRM; Registro backends-verificados.json: versión activa 20 comprobada por API el 2026-10-01, con misma implementación, URL y permisos; pruebas aisladas de la corrección..
- Conexiones: CON-065 (SYS-YOD-OS → GAS-CRM); CON-066 (GAS-CRM → SHEET-CRM); CON-AUTH-CRM (GAS-CRM → GAS-PORTERO); CON-PPP-CARTERA-LECTURA (SYS-POTENCIALES → GAS-CRM).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Quedan reglas de autorización y recorridos de negocio por comprobar; las pruebas aisladas no acreditan todos los permisos en producción..

## SHEET-CRM · Datos de CRM comercial

Almacén lógico de prospectos y seguimiento

- Tipo: google_sheets. Dominio: Ventas. Responsable: Comercial.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: lead, etapa, seguimiento.
- Fuente de verdad: Google Sheets; correspondencia física pendiente.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-066 (GAS-CRM → SHEET-CRM).
- Mejoras: Conservar y verificar alcance antes de ampliar.

## GAS-MOAC-METAS · Metas y objetivos de MOAC

Relacionar metas, objetivos y tareas

- Tipo: apps_script. Dominio: Operación. Responsable: Responsable técnico.
- Evidencia: codigo. Producción: Fuente activa inspeccionada y respaldada el12-oct-2026; puente de entregas propuesto y publicación pendiente..
- Entidades: meta, objetivo, tarea_objetivo.
- Fuente de verdad: Fuente desplegada no disponible.
- Evidencia: [board-aurum/src/App.jsx](https://github.com/yodesarrollomx/board-aurum/blob/096550e5647a63048450b9be848be71901a32a3a/src/App.jsx#L27) — Motor distinto para acciones moac; Lectura API de fuente y versión activa con hashes y respaldos privados; ningún cambio de datos..
- Conexiones: CON-067 (SYS-TAREAS → GAS-MOAC-METAS); CON-068 (GAS-MOAC-METAS → SHEET-MOAC-METAS).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: El libro de metas es distinto del almacén de tareas.

## SHEET-MOAC-METAS · Metas, objetivos y acciones

Almacén lógico de estrategia vinculada a tareas

- Tipo: google_sheets. Dominio: Operación. Responsable: Dirección.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: meta, objetivo, tarea_objetivo.
- Fuente de verdad: Google Sheets; esquema vivo por verificar.
- Evidencia: [board-aurum/src/App.jsx](https://github.com/yodesarrollomx/board-aurum/blob/096550e5647a63048450b9be848be71901a32a3a/src/App.jsx#L1957) — Libro documentado en código.
- Conexiones: CON-068 (GAS-MOAC-METAS → SHEET-MOAC-METAS).
- Mejoras: Conservar y verificar alcance antes de ampliar.

## GAS-INVERSION · Carpeta de inversión

Entregar contenido comercial y guardar diagnóstico de reunión

- Tipo: apps_script. Dominio: Ventas. Responsable: Responsable técnico.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: diagnostico, proyecto, lote, supuesto.
- Fuente de verdad: Apps Script desplegado no disponible.
- Evidencia: [yodesarrollo-board/CLAUDE.md](https://github.com/yodesarrollomx/yodesarrollo-board/blob/4774888ede9caf53684ed7509d36ef7ffe1e126e/CLAUDE.md#L24) — Fuente backend excluida de GitHub.
- Conexiones: CON-069 (SYS-INVERSION → GAS-INVERSION); CON-070 (GAS-INVERSION → SHEET-INVERSION).
- Mejoras: Conservar y verificar alcance antes de ampliar.

## SHEET-INVERSION · Contenido de carpeta comercial

Almacén lógico de contenido y diagnósticos comerciales

- Tipo: google_sheets. Dominio: Ventas. Responsable: Comercial.
- Evidencia: declarado. Producción: No verificado en despliegue.
- Entidades: diagnostico, proyecto, lote, supuesto.
- Fuente de verdad: Google Sheets.
- Evidencia: [yodesarrollo-board/CLAUDE.md](https://github.com/yodesarrollomx/yodesarrollo-board/blob/4774888ede9caf53684ed7509d36ef7ffe1e126e/CLAUDE.md#L21) — Precedencia de contenido.
- Conexiones: CON-070 (GAS-INVERSION → SHEET-INVERSION).
- Mejoras: Conservar y verificar alcance antes de ampliar.

## GAS-PORTERO-RESPALDO · Portero de respaldo

Reintentar autenticación ante falla del original sin reemplazarlo permanentemente

- Tipo: apps_script. Dominio: Identidad. Responsable: Responsable técnico.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: sesion.
- Fuente de verdad: Despliegue real no inspeccionado.
- Evidencia: [yod-portal/os/yod-acceso.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/yod-acceso.js#L16) — Endpoint alterno de identidad.
- Conexiones: CON-073 (SYS-YOD-OS → GAS-PORTERO-RESPALDO); CON-086 (GAS-SALA → GAS-PORTERO-RESPALDO).
- Mejoras: Conservar y verificar alcance antes de ampliar.

## EXT-AURUM-WEB · Sitio de Arquitectura de Autor

Destino externo del cuestionario de experiencia

- Tipo: sitio_externo. Dominio: Ventas. Responsable: Comercial.
- Evidencia: codigo. Producción: No verificado en despliegue.
- Entidades: lead.
- Fuente de verdad: Repositorio externo no clonado.
- Evidencia: [aurum-experiencia/index.html](https://github.com/yodesarrollomx/aurum-experiencia/blob/b67d48a8935c6747caf146cb0b69d25ea5a7ad21/index.html#L23) — Redirect preserva parámetros y fragmento.
- Conexiones: CON-074 (SYS-AURUM-EXPERIENCIA → EXT-AURUM-WEB).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Código de experiencia activo no está en el redirect local.

## GAS-AUX-METRICAS · Fuente de métricas en utilidades auxiliares

Fuente literal de métricas consumida por scripts auxiliares; uso activo no comprobado

- Tipo: apps_script. Dominio: Ventas. Responsable: Marketing.
- Evidencia: pendiente. Producción: No verificado en despliegue.
- Entidades: lead_agregado, cita_agregada.
- Fuente de verdad: Sistema privado; detalle técnico restringido.
- Evidencia: Integración pendiente de verificar.
- Conexiones: CON-078 (SYS-SALA-OPERACION → GAS-AUX-METRICAS).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: No se demostró que el endpoint siga utilizado ni que corresponda al backend actual.

## SVC-SALA-PRODUCTOR · Productor de Sala

Abrir compuertas aprobadas y encolar trabajo sin decidir ni ejecutar

- Tipo: worker. Dominio: Ventas. Responsable: Producción.
- Evidencia: ejecucion. Producción: Productor real38310054319 success; lee la fuente vigente y preserva aprobaciones. No abrió trabajos nuevos en esta vuelta. Reemplazos pendientes de crédito y revisión editorial no se convierten en aprobaciones..
- Entidades: trabajo, pieza, version.
- Fuente de verdad: Configuración de reglas/motores y código de ejecución; ejecución viva pendiente.
- Evidencia: [sala-edicion/nube/sala_productor.py](https://github.com/yodesarrollomx/sala-edicion/blob/dd62430eda613b73b703a3b9052214cbdd432ea7/nube/sala_productor.py#L130) — Abrir compuertas aprobadas y encolar trabajo sin decidir ni ejecutar; [sala-edicion/docs/SALA-CIERRE-ONLINE.md](https://github.com/yodesarrollomx/sala-edicion/blob/4582fc3c42a2ac8459dea7d553c42f9719f07962/docs/SALA-CIERRE-ONLINE.md) — PR270/271 y run38166137118 acreditan cierre, productor/ejecutor y comparación aislada con16 archivos privados byte-verificados. Correo diario registrado y entrada aceptada; recepción y equivalencia completa pendientes.; [sala-edicion/nube/sala_productor.py](https://github.com/yodesarrollomx/sala-edicion/blob/dde4ab0151c5cc36071882380afe7ecf495ecef6/nube/sala_productor.py) — Lote38310054319: productor success. Ningún nuevo trabajo habilitado; las imágenes rehechas esperan revisión editorial.; Ampliación técnica autorizada por Dirección en la conversación actual: recuperación de transporte, publicación acumulativa, correo trazable y conciliación de chinches. Registro previo; la fuente no acredita despliegue. Registro local: docs/arquitectura/sala-nube-20261015.md.; [sala-edicion/docs/SALA-ONLINE.md](https://github.com/yodesarrollomx/sala-edicion/blob/e4da08887e45e984be8ea945ce607db464b0fb52/docs/SALA-ONLINE.md) — PR308 integrado. Productor del Cierre 38688574178 success: 14 fuentes recuperadas/visibles, 29 decisiones sí y 153 trabajos ya existentes; cero nuevos. La ejecución acredita conciliación del proceso, no nueva producción ni aprobación editorial..
- Conexiones: CON-079 (EXT-ACTIONS → SVC-SALA-PRODUCTOR); CON-080 (SVC-SALA-PRODUCTOR → GAS-SALA); CON-SALA-IMAGEN-OPENAI (SVC-SALA-PRODUCTOR → SVC-AUTON-CLOUD); CON-SALA-HIDREAM (SVC-SALA-PRODUCTOR → EXT-MOTORES-MEDIA).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Uso efectivo, configuración y costo en producción no comprobados.

## SVC-SALA-EJECUTOR · Ejecutor de Sala

Procesar trabajos habilitados y subir resultados

- Tipo: worker. Dominio: Ventas. Responsable: Producción.
- Evidencia: ejecucion. Producción: Ejecutor real38310054319 success;124 registros de COLA revisados y0 trabajos habilitados pendientes. Las entregas anteriores y sus evidencias se conservan. No acredita aprobación editorial de las láminas nuevas..
- Entidades: trabajo, pieza, version.
- Fuente de verdad: Configuración de reglas/motores y código de ejecución; ejecución viva pendiente.
- Evidencia: [sala-edicion/nube/sala_ejecutor.py](https://github.com/yodesarrollomx/sala-edicion/blob/dd62430eda613b73b703a3b9052214cbdd432ea7/nube/sala_ejecutor.py#L88) — Procesar trabajos habilitados y subir resultados; [sala-edicion/nube/sala_ejecutor.py](https://github.com/yodesarrollomx/sala-edicion/blob/73902861db96d213a07f788996f50fdcf3c65566/nube/sala_ejecutor.py) — PR265 conserva compuertas, aprobaciones y procedencia; Modal default 0 y CPU de respaldo. CI completo acreditado.; [sala-edicion/nube/medios_reconexion.py](https://github.com/yodesarrollomx/sala-edicion/blob/159d932cd81c2d2c3fda31a862ea60fc0b3ae667/nube/medios_reconexion.py) — PR269 integrado. Run38159239581 success: dos voces originales recuperadas verificadas por MD5/SHA256/tamaño y dos referencias técnicas de COLA actualizadas y leídas de vuelta. Todos los campos operativos/aprobaciones conservados; acuse privado subido y releído byte exacto.; [sala-edicion/docs/SALA-CIERRE-ONLINE.md](https://github.com/yodesarrollomx/sala-edicion/blob/4582fc3c42a2ac8459dea7d553c42f9719f07962/docs/SALA-CIERRE-ONLINE.md) — PR270/271 y run38166137118 acreditan cierre, productor/ejecutor y comparación aislada con16 archivos privados byte-verificados. Correo diario registrado y entrada aceptada; recepción y equivalencia completa pendientes.; [sala-edicion/nube/sala_ejecutor.py](https://github.com/yodesarrollomx/sala-edicion/blob/dde4ab0151c5cc36071882380afe7ecf495ecef6/nube/sala_ejecutor.py) — Lote38310054319: ejecutor success; COLA124 registros,0 trabajos habilitados pendientes,0 entregables nuevos en esta vuelta.; Ampliación técnica autorizada por Dirección en la conversación actual: recuperación de transporte, publicación acumulativa, correo trazable y conciliación de chinches. Registro previo; la fuente no acredita despliegue. Registro local: docs/arquitectura/sala-nube-20261015.md.; [sala-edicion/docs/SALA-ONLINE.md](https://github.com/yodesarrollomx/sala-edicion/blob/e4da08887e45e984be8ea945ce607db464b0fb52/docs/SALA-ONLINE.md) — PR308 integrado. Ejecutor del Cierre 38688574178 success: cero pendientes; cola agregada 138 hecho, 11 fallo y 4 obsoleto. Sin ejecución nueva de medios ni acreditación de entrega de correo..
- Conexiones: CON-081 (EXT-ACTIONS → SVC-SALA-EJECUTOR); CON-082 (SVC-SALA-EJECUTOR → GAS-SALA); CON-083 (SVC-SALA-EJECUTOR → EXT-MOTORES-MEDIA); CON-084 (SVC-SALA-EJECUTOR → EXT-DRIVE); CON-SALA-RECONEXION-MEDIOS (SVC-SALA-EJECUTOR → GAS-SALA); CON-SALA-CIERRE-ONLINE (SVC-SALA-EJECUTOR → EXT-ACTIONS).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Uso efectivo, configuración y costo en producción no comprobados.

## EXT-MOTORES-MEDIA · Motores de generación de contenido

Generar texto, imagen, escena o voz según motor configurado

- Tipo: servicio_externo. Dominio: Ventas. Responsable: Producción.
- Evidencia: ejecucion. Producción: Imágenes por API GPT Image1.5 en servidor propio: prueba real y10 fotografías montadas;6 de27 reemplazos completados,21 pendientes por saldo agotado. Pollinations FLUX y segmind/tiny-sd retirados de producción y revisión. Pruebas CPU anteriores quedan como historia; voz y cámara conservan sus compuertas, Modal sigue opcional..
- Entidades: trabajo, pieza, version.
- Fuente de verdad: Configuración de reglas/motores y código de ejecución; ejecución viva pendiente.
- Evidencia: [sala-edicion/nube/sala_motores.py](https://github.com/yodesarrollomx/sala-edicion/blob/dd62430eda613b73b703a3b9052214cbdd432ea7/nube/sala_motores.py#L37) — Generar texto, imagen, escena o voz según motor configurado; [sala-edicion/nube/prueba_online.py](https://github.com/yodesarrollomx/sala-edicion/blob/6e67927f01829baba72267aad15d59ea60139444/nube/prueba_online.py) — Run 38139680521 success: seis artefactos privados verificados por SHA256, corte 1080x1920 H264/AAC 10.166667s. Entradas sintéticas, sin filas o decisiones de negocio.; [sala-edicion/nube/motores/imagen.py](https://github.com/yodesarrollomx/sala-edicion/blob/dde4ab0151c5cc36071882380afe7ecf495ecef6/nube/motores/imagen.py) — API GPT Image1.5 probada38302218587; montaje real38310054319:10 nuevas fotografías recuperadas,6 sustituciones y4 continuaciones. Quedan21 sustituciones por credit_balance_exhausted; CF y Gemini también429..
- Conexiones: CON-083 (SVC-SALA-EJECUTOR → EXT-MOTORES-MEDIA); CON-SALA-HIDREAM (SVC-SALA-PRODUCTOR → EXT-MOTORES-MEDIA).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Uso efectivo, configuración y costo en producción no comprobados.

## SHEET-PPP-MODELOS · PPP · Libros de cálculo por caso

Conservar entradas, fórmulas nativas, versiones, flujos y datos de diagramas del mismo modelo por caso

- Tipo: google_sheets. Dominio: Ventas. Responsable: Dirección / propietario del libro.
- Evidencia: ejecucion. Producción: Piloto y lectura pública de caso/lista conciliados; migración general y edición en pantalla pendientes.
- Entidades: caso, version, entrada, formula, flujo, geometria, etapa, fuente, revision, cambio.
- Fuente de verdad: Libro privado por caso registrado en SHEET-PORTERO; entradas y fórmulas canónicas. El tablero transporta y presenta resultados; no replica un motor financiero..
- Evidencia: Lectura directa autorizada de un libro piloto; fórmulas nativas y versiones contrastadas. Evidencia detallada en registro operativo privado, sin publicar identificadores ni cifras.; Lectura nativa de programa por cuerpos y flujo por etapas. Campos ausentes quedan pendientes; comparación con proforma activa sin sustituir datos globales. Detalle en registro privado.; [yod-portal/docs/arquitectura/ppp-ficha-etapas.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-ficha-etapas.md) — Dirección autoriza ficha común de cinco motores, tablero nativo y reorganización conversada de etapas con Sheets y coherencia por modificación. Propuesta previa a implementación; no acredita publicación ni operación productiva.; [yod-portal/docs/arquitectura/ppp-read-validation.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-read-validation.md) — Recuperación de lectura con campo financiero inactivo explícito; conserva valores y permisos. Implementación local probada, despliegue y recorrido productivo pendientes.; [yod-portal/docs/arquitectura/ppp-presentaciones.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-presentaciones.md) — Dirección autoriza por chat ejecutar generación de presentaciones desde la versión visible del PPP y conservar sus versiones en el registro existente. Contrato registrado antes de implementar; no acredita despliegue ni aceptación de futuros storyboards.; [yod-portal/docs/arquitectura/ppp40-semilla.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp40-semilla.md) — PPP4 incremental: catálogo literal, grafo puro y semilla incompleta versionada dentro del frontend existente. Persistencia propuesta por módulo opt-in en la MISMA implementación GAS y tablas del master. Sin nueva URL, ACL, segundo motor financiero ni datos privados. Seed_id pre-alta es identidad de borrador, no board_case_id; promoción debe preservar vínculo explícito y no se presenta implementada..
- Conexiones: CON-PPP-MODELO (GAS-PORTERO → SHEET-PPP-MODELOS); CON-PPP-REGISTRO (SHEET-PORTERO → SHEET-PPP-MODELOS).
- Mejoras: PPP · Unificar tablero y fórmulas de potencial en Sheets; VOLUMENESCANONICOS · Volúmenes nativos en todos los PPP verticales y mixtos; PPPPRESENTACIONES · Generar y versionar presentaciones desde el PPP visible.
- Pendientes: La lectura pública verificada del piloto no acredita la edición completa ni otros casos; Faltan otros motores, nuevas altas, capturas por cuerpos y renta neta completa; el presupuesto mensual por etapas es preparación parcial.

## EXT-GITHUB-PUBLISHER-APP · Identidad de publicación GitHub

Crear PR automáticos con identidad propia para que se ejecuten sus revisiones obligatorias

- Tipo: servicio_externo. Dominio: Infraestructura. Responsable: Dirección técnica.
- Evidencia: propuesto. Producción: Pendiente de registro, instalación y comprobación operativa.
- Entidades: identidad temporal, pull request, repositorio autorizado.
- Fuente de verdad: GitHub App privada propiedad de la organización; configuración y llave permanecen fuera del atlas público..
- Evidencia: Diseño registrado para corregir el bloqueo observado de los workflows de PR creados por GITHUB_TOKEN; requiere registro e instalación personal de una App privada de la organización..
- Conexiones: CON-PUBLICADOR-IDENTIDAD (EXT-ACTIONS → EXT-GITHUB-PUBLISHER-APP); CON-PUBLICADOR-SALA (EXT-GITHUB-PUBLISHER-APP → SYS-SALA); CON-PUBLICADOR-MARKETING (EXT-GITHUB-PUBLISHER-APP → SYS-MARKETING).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: La instalación se limita a Sala de Edición y Marketing; no usar credenciales personales en CI; Código probado no acredita una instalación ni publicación correcta.

## STORE-EMD-DRAFTS · Borradores locales cifrados de evaluación

Conservar copia recuperable en el mismo navegador sin sustituir la confirmación del servidor

- Tipo: almacen_navegador. Dominio: Personas. Responsable: Participante autorizado del enlace vigente.
- Evidencia: propuesto. Producción: Propuesta; implementación y publicación pendientes de evidencia privada.
- Entidades: borrador_cifrado, mutacion_pendiente.
- Fuente de verdad: Copia local no confirmada; el backend conserva autoridad sobre revisiones y cierre.
- Evidencia: Diseño de recuperación local y pruebas sintéticas propuestos.
- Conexiones: CON-EMD-DRAFTS-LOCAL (SYS-EMD → STORE-EMD-DRAFTS).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Copia limitada al navegador y enlace vigentes; borrar datos del navegador o cambiar enlace puede impedir recuperación; Almacenamiento o criptografía pueden fallar; el servidor sigue siendo fuente de verdad; Concurrencia entre pestañas y confirmaciones tardías exige aislamiento y revisión explícita.

## SYS-AMALAYA · Amalaya

Seguimiento de espacios, modelos y datos del desarrollo

- Tipo: tablero. Dominio: Desarrollos. Responsable: Dirección y responsable del desarrollo.
- Evidencia: codigo. Producción: Verificación independiente de esta entrega pendiente..
- Entidades: espacio, modelo, supuesto, chinche.
- Fuente de verdad: Registros privados del desarrollo y contratos actuales del tablero; historial de chinches por ID..
- Evidencia: [amalaya-board/src/componentes/FichaEspacio.jsx](https://github.com/yodesarrollo/amalaya-board/blob/a3cf36f508015d288a04288fef040130f30ec3b7/src/componentes/FichaEspacio.jsx) — Fuente de interfaz revisada para estados vacíos y aviso de supuestos..
- Conexiones: CON-AMALAYA-CLIENT (SYS-AMALAYA → GAS-AMALAYA).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: La calidad visual no valida datos comerciales definitivos; no convertir supuestos en hechos..

## GAS-AMALAYA · Motor Amalaya

Servir contratos actuales y conciliar estados de chinches

- Tipo: apps_script. Dominio: Desarrollos. Responsable: Dirección y responsable del desarrollo.
- Evidencia: codigo. Producción: Verificación independiente de esta entrega pendiente..
- Entidades: chinche, historial.
- Fuente de verdad: Registros privados del desarrollo y contratos actuales del tablero; historial de chinches por ID..
- Evidencia: [amalaya-board/apps-script/Code.gs](https://github.com/yodesarrollo/amalaya-board/blob/a3cf36f508015d288a04288fef040130f30ec3b7/apps-script/Code.gs) — Fuente contiene lectura de chinches y chincheTomada; extensión compatible propuesta..
- Conexiones: CON-AMALAYA-CLIENT (SYS-AMALAYA → GAS-AMALAYA); CON-AMALAYA-STORE (GAS-AMALAYA → SHEET-AMALAYA).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: La calidad visual no valida datos comerciales definitivos; no convertir supuestos en hechos..

## SHEET-AMALAYA · Datos de Amalaya

Conservar registros operativos y chinches del desarrollo

- Tipo: google_sheets. Dominio: Desarrollos. Responsable: Dirección y responsable del desarrollo.
- Evidencia: declarado. Producción: Verificación independiente de esta entrega pendiente..
- Entidades: espacio, chinche, historial.
- Fuente de verdad: Registros privados del desarrollo y contratos actuales del tablero; historial de chinches por ID..
- Evidencia: [amalaya-board/README.md](https://github.com/yodesarrollo/amalaya-board/blob/a3cf36f508015d288a04288fef040130f30ec3b7/README.md) — Almacén lógico del tablero; evidencia de correspondencia física y detalles permanecen privados..
- Conexiones: CON-AMALAYA-STORE (GAS-AMALAYA → SHEET-AMALAYA).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: La calidad visual no valida datos comerciales definitivos; no convertir supuestos en hechos..

## STORE-DESPACHO-CORCHO · Mi Corcho · almacén privado de Dirección

Persistir notas y ejes del Corcho en un archivo privado independiente, autorizado solo al propietario exacto

- Tipo: google_sheets. Dominio: Dirección. Responsable: Dirección / propietario único del archivo.
- Evidencia: declarado. Producción: Mi Corcho privado vacío ya preparado, pestaña Corcho con encabezados id/version/payload_json; ACL actual de archivo y raíz owner-only verificadas por coordinador. Integración y persistencia autenticada pendientes; revalidar principal y ACL en cada operación..
- Entidades: nota, configuracion, revision.
- Fuente de verdad: Mi Corcho privado independiente ya preparado; propiedades privadas o fallback de módulo privado, sin publicar identificadores ni notas. Mismo archivo durante provisional y futura migración Ops..
- Evidencia: [board-aurum/apps-script/corcho.gs](https://github.com/yodesarrollomx/board-aurum/blob/388ff869325bd9ea47ba8a2acccf00807fd85f4c/apps-script/corcho.gs) — Fuente integrada de almacenamiento separado, CAS, principal efectivo y ACL Drive exhaustiva; integración runtime pendiente.; Registro privado previo de infraestructura: archivo independiente vacío con Corcho y encabezados, cero notas de prueba. Coordinador acredita ACL vigente owner-only de archivo y raíz; IDs y principal permanecen privados..
- Conexiones: CON-DESPACHO-CORCHO-STORE (GAS-OPERACION → STORE-DESPACHO-CORCHO); CON-PORTERO-CORCHO-STORE (GAS-PORTERO → STORE-DESPACHO-CORCHO).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Dependencia de identidad de ejecución y consentimiento vigentes para verificar privacidad antes de acceder a datos.

## SYS-DESPACHO-3D · Oficina 3D y puesto del autón

Observar y conversar con el autón del proyecto, consultar su PPP y seguir el trabajo en un único puesto. Equipo se monta desde cabina Dirección con época real, transporte autorizado y teardown; conexión productiva pendiente.

- Tipo: interfaz. Dominio: Operación. Responsable: Dirección técnica.
- Evidencia: codigo. Producción: Versión normal126 publicada por PR141 (0351157): presencia de tres proyectos autorizados, puestos PPP/Trabajo/Expediente y pantallas ligadas al caso. Siete recorridos de navegador aprobados con datos sintéticos; accesoGSI400 corregido en OS enviando sólo el origen. No acredita micrófono físico ni apariencia/datos del PPP nativo privado. Puesto2.0 piloto implementado localmente por CHG-PUESTO-AGENTE-2-20261020; sin publicación ni recorrido Chromium HTTP verificados todavía..
- Entidades: caso, sesion, tablero, tarea, recibo.
- Fuente de verdad: Perfil y expediente autorizados por servidor; PPP conserva su libro y Store canónicos..
- Evidencia: [yod-portal/despacho3d/agent-workspace.mjs](https://github.com/yodesarrollomx/yod-portal/blob/5eca769947e60bc5b51389244393e0f63817cf86/despacho3d/agent-workspace.mjs) — Puesto compartido con PPP y ejecución de intención explícita; observar no otorga permisos.; [yod-portal/docs/arquitectura/despacho126-resultados.md](https://github.com/yodesarrollomx/yod-portal/blob/0351157a71ec9fc3c5b3beae70702c92646ece58/docs/arquitectura/despacho126-resultados.md) — Publicación126 con bitácora, geometría de avatar, presencia y estaciones aisladas por caso; evidencia de navegador distingue fixtures de solicitudesGSI reales.; [yod-portal/docs/arquitectura/puesto-agente2.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/puesto-agente2.md) — Puesto2.0 implementado localmente en puesto-agente.mjs/css: avatar existente, hilo visible, vistas propias, resumen de snapshot confirmado y retorno clásico; publicación y recorrido Chromium HTTP pendientes.; [yod-portal/despacho3d/agent-interaction.mjs](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/despacho3d/agent-interaction.mjs) — Interacción frontend local por rutas A/B/C, voz con confirmación y tarjetas con evidencia; producción pendiente.; [yod-portal/docs/arquitectura/despacho-ppp-connection.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/despacho-ppp-connection.md) — Recepción del iframe y confirmación del motor se muestran separadamente; expedientes documentales consultan el PPP sin sesión de trabajador. Seis pruebas aisladas; producción pendiente.; [yod-portal/docs/arquitectura/ppp-read-validation.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-read-validation.md) — Recuperación de lectura con campo financiero inactivo explícito; conserva valores y permisos. Implementación local probada, despliegue y recorrido productivo pendientes.; [yod-portal/docs/retro-office/contrato-integracion.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/retro-office/contrato-integracion.md) — RETRO autorizada: contrato de presentación independiente de Three/WebGL con 13 lugares y backend vigente; primera tanda documental, runtime y publicación pendientes.; [yod-portal/despacho-retro/retro-runtime.mjs](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/despacho-retro/retro-runtime.mjs) — Oficina retro implementada localmente con opt-in en host actual, layout canónico y consumidores vigentes; núcleos Live/Workspace sin renderer3D por fábrica inyectada. Pruebas sintéticas y aceptación productiva separadas..
- Conexiones: CON-OS-DESPACHO-3D (SYS-YOD-OS → SYS-DESPACHO-3D); CON-DESPACHO-3D-MOTOR (SYS-DESPACHO-3D → SVC-AUTON-CLOUD); CON-DESPACHO-3D-PPP (SYS-DESPACHO-3D → SYS-POTENCIALES); CON-ESTADO-EXPORTACION (STORE-AUTON-ESTADO → SYS-DESPACHO-3D); CON-DESPACHO-EXPORTAR-OBSIDIAN (SYS-DESPACHO-3D → EXT-OBSIDIAN); CON-BIBLIOTECA-NOTEBOOKLM (SYS-DESPACHO-3D → EXT-NOTEBOOKLM).
- Mejoras: VOLUMENES · Piloto de navegación del agente y borrador por volúmenes; VOLUMENESCANONICOS · Volúmenes nativos en todos los PPP verticales y mixtos; RETRO · Oficina retro con distribución y funciones vigentes.

## SVC-AUTON-CLOUD · Motor de nube del autón

Ejecutar conversación, consulta y tareas del expediente autorizado, con estado durable.

- Tipo: worker. Dominio: Operación. Responsable: Dirección técnica.
- Evidencia: codigo. Producción: Render dfe9c7a45ddeb997c32b8bd39483be3874e68658 live desde 2026-10-09T05:37:10Z. Cola FIFO persistente con un ejecutor y cuarentena si no termina; historial privado por caso desde esta entrega. Pruebas automáticas de voz/PPP aprobadas; micrófono físico y primera conversación privada por proximidad no acreditados. Imagen Sala: puente GPT Image1.5 en servicio existente; montaje real de10 fotografías. Proveedor de imagen bloqueado por credit_balance_exhausted; no certifica producción completa..
- Entidades: caso, ejecucion, objetivo, tarea, recibo.
- Fuente de verdad: Expediente autorizado y registros de cada dominio; volumen privado para estado, recibos y recuperación..
- Evidencia: Compone motor, voz, investigación, objetivos y conocimiento por caso.; Historia por ejecución, FIFO, progreso confirmado y recuperación; 282 pruebas aprobadas y una omitida, navegadores aprobados; recibo Render dep-db47qobncjis73c3vrp0 live.; Puente de propósito exclusivo e idempotencia desplegado en servicio existente: diagnóstico de crédito/ritmo, una solicitud nueva por minuto y recibos persistentes;559 pruebas pasadas y0 fallos antes del arranque vigente.; [yod-portal/docs/arquitectura/ppp-ficha-etapas.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-ficha-etapas.md) — Dirección autoriza ficha común de cinco motores, tablero nativo y reorganización conversada de etapas con Sheets y coherencia por modificación. Propuesta previa a implementación; no acredita publicación ni operación productiva.; [yod-portal/docs/arquitectura/ppp-read-validation.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-read-validation.md) — Recuperación de lectura con campo financiero inactivo explícito; conserva valores y permisos. Implementación local probada, despliegue y recorrido productivo pendientes.; [yod-portal/docs/arquitectura/ppp-presentaciones.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-presentaciones.md) — Dirección autoriza por chat ejecutar generación de presentaciones desde la versión visible del PPP y conservar sus versiones en el registro existente. Contrato registrado antes de implementar; no acredita despliegue ni aceptación de futuros storyboards.; [yod-portal/docs/arquitectura/ppp40-semilla.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp40-semilla.md) — PPP4 incremental: catálogo literal, grafo puro y semilla incompleta versionada dentro del frontend existente. Persistencia propuesta por módulo opt-in en la MISMA implementación GAS y tablas del master. Sin nueva URL, ACL, segundo motor financiero ni datos privados. Seed_id pre-alta es identidad de borrador, no board_case_id; promoción debe preservar vínculo explícito y no se presenta implementada..
- Conexiones: CON-DESPACHO-3D-MOTOR (SYS-DESPACHO-3D → SVC-AUTON-CLOUD); CON-MOTOR-PORTERO (SVC-AUTON-CLOUD → GAS-PORTERO); CON-MOTOR-ESTADO (SVC-AUTON-CLOUD → STORE-AUTON-ESTADO); CON-MOTOR-JEV (SVC-AUTON-CLOUD → EXT-JEV); CON-MOTOR-DRIVE (SVC-AUTON-CLOUD → EXT-DRIVE); CON-MOTOR-OPENAI (SVC-AUTON-CLOUD → EXT-OPENAI); CON-RENDER-MOTOR (EXT-RENDER → SVC-AUTON-CLOUD); CON-SALA-IMAGEN-OPENAI (SVC-SALA-PRODUCTOR → SVC-AUTON-CLOUD); CON-PPP-ETAPAS-INTENCION (SVC-AUTON-CLOUD → SYS-POTENCIALES); CON-PPP-PRESENTACIONES-JOB (SYS-POTENCIALES → SVC-AUTON-CLOUD); CON-PRESENTACIONES-REGISTRO (SVC-AUTON-CLOUD → GAS-SALA).
- Mejoras: VOLUMENESCANONICOS · Volúmenes nativos en todos los PPP verticales y mixtos; PPPPRESENTACIONES · Generar y versionar presentaciones desde el PPP visible.

## STORE-AUTON-ESTADO · Estado y conocimiento del autón

Conservar fuentes, hechos, versiones, decisiones y recibos del expediente.

- Tipo: almacen_servidor. Dominio: Operación. Responsable: Dirección técnica.
- Evidencia: codigo. Producción: Persistencia con revisión y recibos implementada y probada. La aceptación del ciclo privado de Dirección se registra por separado..
- Entidades: hecho, fuente, version, variante, decision, recibo.
- Fuente de verdad: Volumen privado; las cantidades y fórmulas vigentes permanecen en Sheets..
- Evidencia: Conocimiento por caso, revisiones, versiones y recuperación.; [yod-portal/docs/arquitectura/ppp-presentaciones.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/ppp-presentaciones.md) — Dirección autoriza por chat ejecutar generación de presentaciones desde la versión visible del PPP y conservar sus versiones en el registro existente. Contrato registrado antes de implementar; no acredita despliegue ni aceptación de futuros storyboards..
- Conexiones: CON-MOTOR-ESTADO (SVC-AUTON-CLOUD → STORE-AUTON-ESTADO); CON-ESTADO-EXPORTACION (STORE-AUTON-ESTADO → SYS-DESPACHO-3D).
- Mejoras: PPPPRESENTACIONES · Generar y versionar presentaciones desde el PPP visible.

## EXT-JEV · JEV · búsqueda y selección

Orientar la búsqueda y ordenar pasajes relevantes antes de investigar.

- Tipo: servicio_externo. Dominio: Conocimiento. Responsable: Dirección técnica.
- Evidencia: codigo. Producción: Adaptador implementado; disponibilidad y cobertura dependen de configuración y fuentes autorizadas..
- Entidades: consulta, referencia, pasaje.
- Fuente de verdad: Fuentes autorizadas de cada expediente; la clasificación no confirma por sí sola los hechos..
- Evidencia: Cliente para orientar y filtrar información; conserva límites y errores..
- Conexiones: CON-MOTOR-JEV (SVC-AUTON-CLOUD → EXT-JEV).
- Mejoras: Conservar y verificar alcance antes de ampliar.

## EXT-OPENAI · OpenAI · conversación y ejecución

Proveer voz y respuestas con herramientas del servidor.

- Tipo: servicio_externo. Dominio: Infraestructura. Responsable: Dirección técnica.
- Evidencia: codigo. Producción: Voz configurada y disponible en el piloto. Micrófono físico e interacción de Dirección requieren aceptación independiente. Imagen: generación real comprobada; saldo agotado confirmado para GPT Image1.5. Quedan21 reemplazos sin producir..
- Entidades: sesion, audio, transcripcion, llamada_herramienta.
- Fuente de verdad: Configuración de sesión y herramientas autorizadas en servidor; resultados deben comprobarse contra registros de negocio..
- Evidencia: Sesión de voz y herramientas conectadas desde el servidor.; [sala-edicion/nube/motores/imagen.py](https://github.com/yodesarrollomx/sala-edicion/blob/dde4ab0151c5cc36071882380afe7ecf495ecef6/nube/motores/imagen.py) — GPT Image1.5 real por servidor existente; código429 credit_balance_exhausted e insufficient_quota confirmado38310564537. Configuración accesible no equivale a saldo disponible..
- Conexiones: CON-MOTOR-OPENAI (SVC-AUTON-CLOUD → EXT-OPENAI); CON-BANDEJA-IA (GAS-BANDEJA-NUBE → EXT-OPENAI); CON-GRAFO-IA (EXT-ACTIONS → EXT-OPENAI); CON-PPP2-OPENAI (GAS-PPP2 → EXT-OPENAI).
- Mejoras: Conservar y verificar alcance antes de ampliar.

## EXT-RENDER · Render · alojamiento del motor

Alojar el servicio existente y su volumen persistente.

- Tipo: infraestructura. Dominio: Infraestructura. Responsable: Dirección técnica.
- Evidencia: ejecucion. Producción: Commit b88ce380 confirmado live el 7-oct-2026 05:08:53 UTC. Disponibilidad comprobada a 05:10:46 y 05:10:56 UTC; no promesa de continuidad ininterrumpida..
- Entidades: version, despliegue, estado_servicio.
- Fuente de verdad: Configuración efectiva y versión activa del proveedor, separadas de los blueprints del repositorio..
- Evidencia: Alojamiento del servicio con volumen durable.; Conector Render confirmó la versión activa y el monitor de disponibilidad obtuvo dos muestras listas; recibos en la bitácora privada..
- Conexiones: CON-RENDER-MOTOR (EXT-RENDER → SVC-AUTON-CLOUD); CON-HORARIOS-RENDER (EXT-RENDER → SVC-HORARIOS-CLOUD).
- Mejoras: Conservar y verificar alcance antes de ampliar.

## EXT-OBSIDIAN · Obsidian · bóveda de conocimiento

Relacionar notas, fuentes y decisiones del expediente mediante una bóveda portable.

- Tipo: aplicacion_local. Dominio: Conocimiento. Responsable: Dirección técnica.
- Evidencia: propuesto. Producción: Exportación Markdown/ZIP implementada. Instalación de bóveda y sincronización continua no acreditadas..
- Entidades: nota, enlace, exportacion.
- Fuente de verdad: Notas derivadas y referencias; originales en Drive y cálculos oficiales en Sheets..
- Evidencia: [yod-portal/docs/arquitectura/despacho-conocimiento.md](https://github.com/yodesarrollomx/yod-portal/blob/5eca769947e60bc5b51389244393e0f63817cf86/docs/arquitectura/despacho-conocimiento.md) — Exportar una bóveda no instala Obsidian ni acredita sincronización..
- Conexiones: CON-DESPACHO-EXPORTAR-OBSIDIAN (SYS-DESPACHO-3D → EXT-OBSIDIAN).
- Mejoras: Conservar y verificar alcance antes de ampliar.

## EXT-NOTEBOOKLM · NotebookLM · consulta documental prevista

Registrar la herramienta documental mencionada para Biblioteca y comprobar su forma de acceso.

- Tipo: servicio_externo. Dominio: Conocimiento. Responsable: Dirección técnica.
- Evidencia: propuesto. Producción: Mencionado en la biblioteca del entorno; no se acredita conexión ejecutable ni acceso a notebooks..
- Entidades: fuente, referencia.
- Fuente de verdad: Documentos originales autorizados; API y sincronización por verificar..
- Evidencia: [yod-portal/despacho3d/entorno.mjs](https://github.com/yodesarrollomx/yod-portal/blob/5eca769947e60bc5b51389244393e0f63817cf86/despacho3d/entorno.mjs) — Biblioteca menciona NotebookLM como capacidad por verificar..
- Conexiones: CON-BIBLIOTECA-NOTEBOOKLM (SYS-DESPACHO-3D → EXT-NOTEBOOKLM).
- Mejoras: Conservar y verificar alcance antes de ampliar.

## SVC-HORARIOS-CLOUD · Vigilante y programador en nube

Observar horarios declarados y recuperar sólo ejecuciones actuales omitidas, sin depender de las sesiones de chat.

- Tipo: worker. Dominio: Infraestructura. Responsable: Dirección técnica.
- Evidencia: ejecucion. Producción: Proceso residente observado en Render por dos ciclos verificables y logs consecutivos; sin sesiones de chat. Despacho real de recuperación pendiente de App autorizada..
- Entidades: horario, reserva, ejecucion, recibo.
- Fuente de verdad: Estado privado del servicio existente y ejecuciones reales de Actions; reglas editoriales y datos de negocio conservan sus fuentes..
- Evidencia: Dirección autoriza prioridad1: horarios, vigilancia, recuperación segura y evidencia en Accesos.; Verificador38182585661 confirma versión viva y dos ciclos independientes; estado técnico cifrado/readback. Recuperación por App sigue pendiente..
- Conexiones: CON-HORARIOS-RENDER (EXT-RENDER → SVC-HORARIOS-CLOUD); CON-HORARIOS-ESTADO (SVC-HORARIOS-CLOUD → STORE-HORARIOS-CLOUD); CON-HORARIOS-ACTIONS (SVC-HORARIOS-CLOUD → EXT-ACTIONS); CON-HORARIOS-ACCESOS (SVC-HORARIOS-CLOUD → SYS-CONTROL); CON-BANDEJA-SALUD (GAS-BANDEJA-NUBE → SVC-HORARIOS-CLOUD).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: No acreditar verde sin prueba vigente; reconcilación de efectos inciertos antes de otro intento..

## STORE-HORARIOS-CLOUD · Estado privado de horarios

Conservar recibos, reservas de ejecución y configuración de la App cifrada para reconciliar reinicios sin duplicar efectos.

- Tipo: almacen_servidor. Dominio: Infraestructura. Responsable: Dirección técnica.
- Evidencia: ejecucion. Producción: Estado cifrado escrito y releído en el volumen privado del servicio; reservas de efectos externos sólo probadas con dobles, pues App aún no instalada..
- Entidades: horario, reserva, ejecucion, recibo.
- Fuente de verdad: Estado privado del servicio existente y ejecuciones reales de Actions; reglas editoriales y datos de negocio conservan sus fuentes..
- Evidencia: Dirección autoriza prioridad1: horarios, vigilancia, recuperación segura y evidencia en Accesos.; Verificador38182585661 confirma versión viva y dos ciclos independientes; estado técnico cifrado/readback. Recuperación por App sigue pendiente..
- Conexiones: CON-HORARIOS-ESTADO (SVC-HORARIOS-CLOUD → STORE-HORARIOS-CLOUD).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: No acreditar verde sin prueba vigente; reconcilación de efectos inciertos antes de otro intento..

## GAS-BANDEJA-NUBE · Ejecutor de Bandeja en nube

Revisar los encargos BANDEJA existentes, rehacer borradores por API y ejecutar sólo envíos aprobados

- Tipo: apps_script. Dominio: Dirección. Responsable: Dirección.
- Evidencia: codigo. Producción: Proyecto Google creado y publicado por API; fuente/hash/versión2 cotejados sobre la misma implementación. Consentimiento Gmail, libro efectivo, timer nativo, relevo y envío pendientes..
- Entidades: tarea, borrador, aprobacion, recibo.
- Fuente de verdad: BANDEJA en SHEET-OPERACION; Gmail conserva borradores y mensajes. Registro técnico aparte sólo para idempotencia y salud..
- Evidencia: Dirección autorizó continuar la migración de automatizaciones a APIs de nube y preparar el cierre para Claude Chrome.; Instalación API38187136866 y actualización38187558929:fuente exacta y versión2 sobre proyecto dedicado original, cero escrituras de negocio; no son eventos del timer..
- Conexiones: CON-BANDEJA-TAREAS (GAS-BANDEJA-NUBE → SHEET-OPERACION); CON-BANDEJA-GMAIL (GAS-BANDEJA-NUBE → EXT-GMAIL); CON-BANDEJA-IA (GAS-BANDEJA-NUBE → EXT-OPENAI); CON-BANDEJA-RECIBOS (GAS-BANDEJA-NUBE → STORE-BANDEJA-RECIBOS); CON-BANDEJA-SALUD (GAS-BANDEJA-NUBE → SVC-HORARIOS-CLOUD); CON-BANDEJA-PORTERO (GAS-BANDEJA-NUBE → GAS-PORTERO).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Gmail y Sheets no comparten transacción; no prometer entrega ni cancelación sin recibo real.; Rutina Claude y nuevo ejecutor no pueden enviar en paralelo..

## STORE-BANDEJA-RECIBOS · Recibos privados de Bandeja

Reservar efectos antes de Gmail y conciliar resultados inciertos sin repetir envíos

- Tipo: almacen_tecnico. Dominio: Dirección. Responsable: Dirección.
- Evidencia: codigo. Producción: Reserva/permiso privados implementados y probados con dobles. ScriptProperties reales de la rutina no se acreditan hasta ejecutar instalación con el propietario..
- Entidades: solicitud, huella, recibo.
- Fuente de verdad: Sólo intención/resultado técnico de los efectos producidos por GAS-BANDEJA-NUBE..
- Evidencia: Almacén técnico privado propuesto; no copia ni sustituye tareas, comentarios o borradores de los sistemas canónicos.; 44 regresiones de Bandeja/vigilante: identidad real, reserva, veto privado, respuesta perdida, reinicio, conciliación, timer/observación y salud con fechas. Pruebas sintéticas..
- Conexiones: CON-BANDEJA-RECIBOS (GAS-BANDEJA-NUBE → STORE-BANDEJA-RECIBOS).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Cupo de ScriptProperties: los resultados inciertos no se podan ni se reintentan por falta de espacio..

## SYS-MERCADO · Mercado Hermosillo 2020–2030

Diagrama de oferta y demanda de vivienda nueva del municipio de Hermosillo por año (2020–2025 observado, 2026 cierre estimado con rango, 2027–2030 escenarios condicionados a supuestos con cruces de precio), con cada cifra rastreable a su fuente y la pendiente de las curvas declarada como supuesto

- Tipo: tablero. Dominio: Mercado. Responsable: Dirección.
- Evidencia: codigo. Producción: Tablero estático en Pages, en el menú de YOD OS bajo PPP (código MH, marco shell.js). Fase 2 (CHG-MERCADO-HMO-F2-20261101): P = índice SHF Hermosillo base 2017=100, real a precios de 2025 (INPC promedio anual); cierre 2026 estimado; escenarios 2027–2030 del motor base/motor/escenarios.py con supuestos de base/fase2/f2-c09-supuestos; cada chunk con dictamen independiente en auditoria/..
- Entidades: serie, fuente, equilibrio, supuesto.
- Fuente de verdad: mercado/hermosillo-2020-2030/base/series-integradas.csv (fuentes públicas: SNIIV/SEDATU, INEGI, Banxico, SHF, CANADEVI/prensa); sin hojas privadas.
- Evidencia: [yod-portal/mercado/hermosillo-2020-2030/index.html](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/mercado/hermosillo-2020-2030/index.html) — Tablero estático: curvas de elasticidad constante ancladas al punto observado (P_t, Q_t) por año, lee data.json por fetch; [yod-portal/mercado/hermosillo-2020-2030/base/series-integradas.csv](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/mercado/hermosillo-2020-2030/base/series-integradas.csv) — Base de 1,331 valores con fuente, URL, localizador, corte y calidad (contrato en base/CONTRATO.md); muestreo independiente 26/26 coincidencias en auditoria/; Encargo de Dirección 1-nov-2026 (Buzón Claude ↔ ChatGPT fila 505, ID CG-HMO-OFERTA-DEMANDA-20261101): publicar el HTML en GitHub de Yodesarrollo para cruzar datos después y enlazarlo bajo Plan de Potencial; el enlace en el menú se registra como propuesta aparte (código de acceso y Control Maestro); [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js) — Sistema presente en el catálogo canónico, debajo de SYS-POTENCIALES, con código MH y destino en este repo; [yod-portal/mercado/hermosillo-2020-2030/index.html](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/mercado/hermosillo-2020-2030/index.html) — Tarjeta «Supuestos para tus PPP» (PLAN-09): plusvalía nominal y sin inflación, promedio compuesto de tres años, absorción del municipio al año y al mes, lo que va al corte y la fecha de corte SNIIV/SHF que el plan debe anotar; todo calculado de data.json.
- Conexiones: Ninguna integración comprobada.
- Mejoras: Conservar y verificar alcance antes de ampliar.

## SYS-PPP2 · PPP 2 · el vivero de planes

Cultivar cada plan de potencial: nace como semilla, se nutre de datos con fuente, itera (mueve capital y arranque de obra, se prueba contra los golpes y se presenta al consejo de planes) y pide lo que no puede resolver solo; muestra primero lo que recibe el dueño y en cuánto tiempo. El plan es el autón: no hay un agente aparte

- Tipo: tablero. Dominio: Ventas. Responsable: Dirección.
- Evidencia: ejecucion. Producción: Publicada en GitHub Pages desde el 12-nov-2026 y en el menú de YOD OS (PR 354 de yod-portal). En uso con la sesión de Dirección: rondas, pruebas de estrés, investigación y consejo por API. Desde el 13-nov-2026 (PR 103) pinta al instante lo último que vio con esa sesión y trae lo nuevo en fondo: reabrir un plan lo pinta en 1 a 4 s y trae lo nuevo hacia los 4 s (antes, de 26 a 35 s)..
- Entidades: plan, version, dato, pregunta, candado, hallazgo, voto_consejo, prueba_estres, ronda.
- Fuente de verdad: El libro de cada plan en Google Sheets (SHEET-PPP2).
- Evidencia: [potenciales-yod/ppp2.js](https://github.com/yodesarrollomx/potenciales-yod/blob/4694f7db9a3de4d5415e711d090140e6a2875f01/ppp2.js) — Vivero y plan vivo en primera persona: presenta lo que calcula el libro, pinta al instante lo último que vio con esa sesión y no guarda nada hasta traer lo nuevo; nunca borra la credencial del Portero; [yod-portal/os/catalogo.js](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/os/catalogo.js) — Entrada PPP 2 del menú con el código PT; Comprobado en vivo el 13-nov-2026 con la sesión de Dirección: al reabrir un plan pintó lo último que vio a los 1.3 s y trajo lo nuevo a los 4 s; al convocar al consejo repintó el plan con la respuesta, sin volver a pedirlo..
- Conexiones: CON-PPP2-SERVIDOR (SYS-PPP2 → GAS-PPP2); CON-ARBOL-NAVEGACION (SYS-PPP2 → SYS-ARBOL-PPP).
- Mejoras: ARBOLPPP · Árbol de decisiones del PPP con reglas editables, vista previa y comparador.
- Pendientes: La siguiente pregunta se ordena con un criterio del oficio, no con un cálculo de sensibilidad; Lo último que vio cada persona queda en su navegador, atado a su sesión y por 12 h (se borra si la sesión se rechaza): quien comparte un equipo con la misma sesión comparte esa copia; Mientras corre una ronda, las cifras de la versión de trabajo se ven a medias: la página lo avisa y no deja aprobarla.

## GAS-PPP2 · PPP 2 · servidor

Validar la sesión con el Portero, leer el libro del plan y escribir sólo celdas permitidas con bitácora, revisión y request_id; correr la ronda, las pruebas de estrés, el consejo de planes y la investigación por API (también solo, con el latido cada 30 minutos). No calcula finanzas: compara cifras del libro

- Tipo: apps_script. Dominio: Ventas. Responsable: Responsable técnico del backend.
- Evidencia: ejecucion. Producción: Versión 17 activa sobre la misma implementación desde el 23-nov-2026 (trae las rutas del Árbol PPP, encendidas por la configuración del vivero). Antes, la versión 8 del 13-nov-2026 comprobó en vivo: escrituras con bitácora, ronda a pedido y ronda del latido, pruebas de estrés, investigación por API con búsqueda en la web, consejo por API con los siete votos (sesión de prueba en una copia de un plan, 31 s) y lectura desde lo ya leído: 1.7 a 2.4 s en el servidor, contra 9 a 22 s cuando hay que leer el libro..
- Entidades: plan, version, dato, pregunta, candado, hallazgo, pedido, bitacora, ronda, diario_de_ronda, voto_consejo.
- Fuente de verdad: Fuente en GitHub (server/ppp2/PPP2.gs) pegada sin cambios en la versión 8 de la misma implementación; los datos viven en los libros.
- Evidencia: [potenciales-yod/server/ppp2/PPP2.gs](https://github.com/yodesarrollomx/potenciales-yod/blob/4694f7db9a3de4d5415e711d090140e6a2875f01/server/ppp2/PPP2.gs) — Contrato ppp2-servidor-v1: canje con board=PT, allowlist de escrituras, LockService, revisión y bitácora; ronda con diario de recuperación; consejo con siete votos sobre la misma huella; caché de lo leído con llave por última modificación y sello de la bitácora; Versión 8 publicada el 13-nov-2026. Registro de ejecuciones: la primera lectura tardó 22.1 s (canje y libro en frío) y las siguientes 1.7 y 2.4 s con lo ya leído; el consejo tardó 30.9 s con siete votos por API y respondió con el plan ya leído.; Versión 17 publicada el 23-nov-2026 08:05 (Hermosillo) como «Versión nueva» sobre la misma implementación (antes versión 16): archivo nuevo ArbolPPP.gs y los enganches del árbol en Código.gs (main ccfb4f4); Visor.gs sin cambio. Antes de publicar, lo guardado era idéntico byte a byte a lo de la versión 16, sin cambios ajenos. Comprobado sólo con GET y el árbol apagado: ppp2-meta igual que siempre, arbol-definicion responde «apagado» con sesión y «liga» con clave falsa, el vivero lista los mismos 6 planes..
- Conexiones: CON-PPP2-SERVIDOR (SYS-PPP2 → GAS-PPP2); CON-PPP2-PORTERO (GAS-PPP2 → GAS-PORTERO); CON-PPP2-LIBROS (GAS-PPP2 → SHEET-PPP2); CON-PPP2-DRIVE (GAS-PPP2 → EXT-DRIVE); CON-PPP2-ANTHROPIC (GAS-PPP2 → EXT-ANTHROPIC); CON-PPP2-OPENAI (GAS-PPP2 → EXT-OPENAI); CON-MCP-PPP (SYS-YOD-MCP → GAS-PPP2); CON-ARBOL-SERVIDOR (SYS-ARBOL-PPP → GAS-PPP2); CON-ARBOL-MAESTRO (GAS-PPP2 → SHEET-PPP-MAESTRO).
- Mejoras: ARBOLPPP · Árbol de decisiones del PPP con reglas editables, vista previa y comparador.
- Pendientes: Revocar una sesión tarda hasta 10 minutos por la caché del canje, igual que en el Portero; Mientras corre una ronda, unas pruebas o el consejo (minutos), nadie puede guardar cambios en ningún plan: el servidor atiende de uno en uno; La API de IA cobra por uso; la clave vive sólo en las propiedades del script y el texto de error del proveedor no se guarda; Lo ya leído de un libro se guarda hasta 6 h, pero su llave cambia en cuanto el libro cambia; si Drive tardara en enterarse de un cambio hecho a mano en la hoja, se vería en cuanto se entere.

## SHEET-PPP2 · PPP 2 · vivero y libros de plan

Registro de planes y un libro por plan con todas las fórmulas: tres versiones, revisión para fondos, reparto, preguntas del oficio, candados, hallazgos, consejo, pruebas, rondas y bitácora. El libro calcula además la edad y el ciclo del plan: qué versión defiende, su huella, el siguiente paso, la evidencia y el paso de capital de la ronda

- Tipo: google_sheets. Dominio: Ventas. Responsable: Dirección / propietario del libro.
- Evidencia: ejecucion. Producción: Plantilla ppp2-libro-v1 y un libro por plan en el Drive de Dirección; Google Sheets recalcula las tres versiones. En vivo: rondas, pruebas de estrés y, el 13-nov-2026, una sesión del consejo por API con siete votos que llevan la huella y la evidencia de la versión (copia de prueba, archivada después)..
- Entidades: plan, dato, producto, palanca, flujo_mensual, version, reparto, pregunta, candado, hallazgo, voto_consejo, prueba_estres, ronda, bitacora.
- Fuente de verdad: Ver relaciones de persistencia; confirmar deployment y esquema.
- Evidencia: [potenciales-yod/ppp2/libro/generar.py](https://github.com/yodesarrollomx/potenciales-yod/blob/4694f7db9a3de4d5415e711d090140e6a2875f01/ppp2/libro/generar.py) — Generador de la plantilla con fórmulas nativas; Libros reales creados en el Drive de Dirección; comparación de resultados contra el borrador hecha en privado..
- Conexiones: CON-PPP2-LIBROS (GAS-PPP2 → SHEET-PPP2).
- Mejoras: ARBOLPPP · Árbol de decisiones del PPP con reglas editables, vista previa y comparador.
- Pendientes: Quien edita el libro a mano puede romper una fórmula: las pestañas calculadas llevan protección de aviso; Los identificadores de los libros no se publican; Un voto del consejo sin la huella de la versión no cuenta.

## EXT-ANTHROPIC · Claude · API de Anthropic

Claude por API: explica en palabras qué cambió entre la versión aprobada del grafo y la rehecha a pedido, y en PPP 2 vota en el consejo de planes (siete jueces por separado) e investiga con búsqueda en la web.

- Tipo: servicio_externo. Dominio: Infraestructura. Responsable: Dirección técnica.
- Evidencia: ejecucion. Producción: Comprobado el 12-nov-2026: los borradores G-20261112-1147 y G-20261112-1203 salieron con explicación de Claude por API (registro de la rama grafo-datos, ia=claude). La clave vive sólo como secreto del flujo..
- Entidades: diferencia_grafo, explicacion.
- Fuente de verdad: El grafo rehecho y su diferencia contra el aprobado. La explicación es un resumen validado contra un esquema fijo; no decide ni publica nada..
- Evidencia: [potenciales-yod/grafo-motor/ia.py](https://github.com/yodesarrollomx/potenciales-yod/blob/e3217cca26d63fbaa65cf90b50c3a2958af0ad13/grafo-motor/ia.py) — Petición con herramienta y esquema fijo, y un segundo intento si la primera respuesta llega mal formada.; [potenciales-yod/.github/workflows/grafo-rehacer.yml](https://github.com/yodesarrollomx/potenciales-yod/blob/685ed2ccb0e1d7cf1224fe4216bc071349e7751c/.github/workflows/grafo-rehacer.yml) — Corridas 43283429071 y 43286094367 del 12-nov-2026: pedidos de rehacer con explicación de Claude..
- Conexiones: CON-GRAFO-IA-CLAUDE (EXT-ACTIONS → EXT-ANTHROPIC); CON-PPP2-ANTHROPIC (GAS-PPP2 → EXT-ANTHROPIC).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Costo por uso. Sin clave o sin respuesta, el grafo se rehace igual, sin explicación.; En PPP 2 la clave vive sólo en las propiedades del script del servidor (no en Actions); cada sesión del consejo son siete consultas y cada investigación una, con costo por uso..

## EXT-GRAFO-APP · GitHub App · YOD Grafo borrador

Abrir y poner al día el PR del borrador del grafo para que sus pruebas corran sin la aprobación manual que GitHub pide a los PR de un flujo.

- Tipo: servicio_externo. Dominio: Infraestructura. Responsable: Dirección técnica.
- Evidencia: ejecucion. Producción: Instalada el 12-nov-2026 (hora de Hermosillo) por decisión de Dirección (DEC-21). Comprobada el 13-nov-2026: el PR 97 lo abrió la App, sus pruebas corrieron solas y se aprobó con un solo «Merge pull request»..
- Entidades: pr_borrador.
- Fuente de verdad: Instalación de la App en la organización (sólo potenciales-yod) y los secretos GRAFO_APP_ID y GRAFO_APP_PRIVATE_KEY del repositorio..
- Evidencia: [potenciales-yod/.github/workflows/grafo-rehacer.yml](https://github.com/yodesarrollomx/potenciales-yod/blob/6b5cc19a0ff4cecc17ff230e843de853df2045e2/.github/workflows/grafo-rehacer.yml) — Si existen los secretos, el flujo saca un token de la App (acción fijada por commit) sólo para subir la rama del borrador y abrir o poner al día su PR.; [potenciales-yod/.github/workflows/grafo-rehacer.yml](https://github.com/yodesarrollomx/potenciales-yod/blob/6b5cc19a0ff4cecc17ff230e843de853df2045e2/.github/workflows/grafo-rehacer.yml) — PR 97 abierto por yod-grafo-borrador[bot] el 13-nov-2026; pruebas sin «Approve workflows to run»; fusionado 02:03:10Z..
- Conexiones: CON-GRAFO-APP (EXT-ACTIONS → EXT-GRAFO-APP).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Credencial con escritura de contenido y PR en un solo repositorio; su llave vive sólo como secreto de Actions. Si falla o falta, el flujo vuelve a los dos toques..

## SYS-YOD-MCP · MCP YOD OS

Acceso por funciones desde asistentes compatibles; primer adaptador PPP y visor. Sin copiar el motor ni dar acceso general a las hojas.

- Tipo: integracion. Dominio: Control. Responsable: Dirección.
- Evidencia: ejecucion. Producción: HTTP compartido v0.1.0 en https://yod-os-mcp.onrender.com/mcp, comprobado 15-nov-2026. Catálogo vacío. stdio con edición implementado/probado sintéticamente; clientes individuales pendientes de configuración..
- Entidades: capacidad, vista_autorizada, cambio_preparado, recibo.
- Fuente de verdad: Contratos y libros existentes de cada sistema; no base de negocio nueva..
- Evidencia: [potenciales-yod/mcp/README.md](https://github.com/yodesarrollomx/potenciales-yod/blob/4694f7db9a3de4d5415e711d090140e6a2875f01/mcp/README.md) — Adaptador implementado en mcp/: SDK MCP, visor compartido y edición PPP2 por sesión local; pruebas aisladas.; [yod-portal/docs/arquitectura/mcp-yod-live.json](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/mcp-yod-live.json) — 2026-11-15T17:56:39Z: SDK externo inicializa HTTP y lee liga activa; resumen y flujo iguales al visor. Sin escrituras reales ni clientes instalados.; [yod-portal/docs/arquitectura/mcp-operativo.md](https://github.com/yodesarrollomx/yod-portal/blob/82f597bee316c942e4f631a507c7f8277178fcd3/docs/arquitectura/mcp-operativo.md) — Conexión local desde YOD con planes elegidos, permiso por llamada, registro mediante CLI, diagnóstico y recibos enlazados; implementación local, sin aceptación privada de producción..
- Conexiones: CON-MCP-PPP (SYS-YOD-MCP → GAS-PPP2).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: Una liga del visor es acceso por posesión; apagarla conserva el plazo de revocación del servidor.; MCP no certifica calidad de datos ni rentabilidades..

## SYS-ARBOL-PPP · PPP · Árbol de decisiones

Armar un PPP paso a paso: se empieza con el predio y cada dato definido abre la rama siguiente. Un motor puro de reglas (sin red) calcula una vista previa rotulada «estimado, no sincronizado», compara dos opciones lado a lado y valida la edición de reglas; la definición se lee del libro PPP Maestro y el plan se guarda como una columna de ese libro por rutas del servidor existente. El plan completo y lo guardado salen del libro.

- Tipo: interfaz. Dominio: Ventas. Responsable: Dirección.
- Evidencia: ejecucion. Producción: Publicado y encendido el 23-nov-2026 (servidor PPP 2, versión 17; configuración del vivero arbol = sí). Probado primero en una copia privada del libro Maestro y después en el Maestro real: la página dice «Conectado al libro», guarda un plan como columna en Borrador, lo abre de vuelta y lo reemplaza; un texto que empieza con = queda como texto. La vista previa sigue calculándose en el navegador y rotulada como estimado. Se apaga con arbol = no (tarda hasta dos minutos)..
- Entidades: nodo, regla, opcion, fuente_de_valor, componente_del_edificio, rango, version_de_definicion, estado_de_dato, alerta_con_ruta, escenario, columna_de_plan, umbral_de_prueba, area_del_edificio.
- Fuente de verdad: Ver relaciones de persistencia; confirmar deployment y esquema.
- Evidencia: [potenciales-yod/arbol-ppp/motor.js](https://github.com/yodesarrollomx/potenciales-yod/blob/4694f7db9a3de4d5415e711d090140e6a2875f01/arbol-ppp/motor.js) — Motor puro de reglas: carga y valida la definición, evalúa, sugiere, compara y arma el paquete del visor; sin red, almacenamiento ni eval.; [potenciales-yod/arbol-ppp/servidor.js](https://github.com/yodesarrollomx/potenciales-yod/blob/4694f7db9a3de4d5415e711d090140e6a2875f01/arbol-ppp/servidor.js) — Puente de la página con el servidor del PPP 2: pide la definición, guarda y abre planes con la sesión del Portero; sin sesión, apagado o sin red la pantalla sigue como calculadora y lo dice.; [potenciales-yod/server/ppp2/ArbolPPP.gs](https://github.com/yodesarrollomx/potenciales-yod/blob/4694f7db9a3de4d5415e711d090140e6a2875f01/server/ppp2/ArbolPPP.gs) — Rutas del árbol en el servidor del PPP 2, apagadas por omisión. Fuente en el repositorio: no acredita publicación ni despliegue.; [potenciales-yod/ppp2.js](https://github.com/yodesarrollomx/potenciales-yod/blob/4694f7db9a3de4d5415e711d090140e6a2875f01/ppp2.js) — Sin entrada nueva en el menú ni código de permiso nuevo: el PPP único enseña el enlace solo cuando el servidor dice que el árbol está encendido.; 23-nov-2026, copia privada del Maestro: guardar creó la columna P en Borrador con la marca «Árbol PPP» en I-06, las 84 fórmulas de la plantilla J copiadas y ajustadas, las columnas J a O sin cambios y un renglón en CAMBIOS; abrir regresó nombre, decisiones y m²; reemplazar escribió en la misma columna (V1 a V2) con su renglón «Columna actualizada»; un nombre que empieza con = quedó como texto (stringValue). Después, en el Maestro real, un plan de prueba quedó en la columna P con el mismo resultado. Comparado celda por celda contra una exportación previa de cada libro..
- Conexiones: CON-ARBOL-SERVIDOR (SYS-ARBOL-PPP → GAS-PPP2); CON-ARBOL-NAVEGACION (SYS-PPP2 → SYS-ARBOL-PPP).
- Mejoras: ARBOLPPP · Árbol de decisiones del PPP con reglas editables, vista previa y comparador.
- Pendientes: El caso de muestra, los valores de referencia y los textos de origen de la definición son inventados o iniciales; los valores reales se ajustan en el libro privado. Solo se publica una lista cerrada de archivos, revisada antes de cada rama.; La vista previa calcula en el navegador con una fórmula escrita como datos: es una excepción de Dirección y exige prueba de concordancia con el libro.; El visor real no muestra el aviso de plan fuera del horizonte de 60 meses ni usa los umbrales propios de las pruebas en sus indicadores.; Mientras el servidor no esté publicado y encendido, la página del árbol es una calculadora suelta de vista previa: no pide sesión y cualquiera con la dirección la abre (no trae datos reales).; El guardado se probó solo contra un doble de Sheets: antes de encenderlo hay que probarlo en una copia privada del libro..

## SHEET-PPP-MAESTRO · PPP Maestro · base de planes y definición del árbol

Libro de Dirección con una fila por factor del PPP y una columna por plan. Guarda además la definición del árbol en nueve pestañas ARBOL_* (nodos, opciones, reglas, factores, componentes, flujos, tipos, listas y versiones) y una columna de prueba con datos sintéticos.

- Tipo: google_sheets. Dominio: Ventas. Responsable: Dirección / propietario del libro.
- Evidencia: ejecucion. Producción: En uso desde el 23-nov-2026: el servidor PPP 2 (versión 17) lee las pestañas ARBOL_* y guarda los planes del árbol como columnas en Borrador de MAESTRO, con renglón en CAMBIOS. El primer guardado real es una columna de prueba de instalación (columna P), marcada como tal en su nombre. Las nueve pestañas ARBOL_* coinciden por huella con la definición del repositorio..
- Entidades: factor, plan_por_columna, definicion_del_arbol, version_de_definicion, bitacora_de_cambios.
- Fuente de verdad: Ver relaciones de persistencia; confirmar deployment y esquema.
- Evidencia: Definición del árbol y factores nuevos cargados en el libro por una persona con acceso, con respaldo previo, lectura de vuelta y renglón en la pestaña CAMBIOS. El libro es privado y no está en ningún repositorio.; 23-nov-2026: un plan de prueba guardado desde la página del árbol quedó en la columna P de MAESTRO (Borrador, fórmulas de la plantilla J intactas, J a O sin cambios, renglón 11 de CAMBIOS)..
- Conexiones: CON-ARBOL-MAESTRO (GAS-PPP2 → SHEET-PPP-MAESTRO).
- Mejoras: ARBOLPPP · Árbol de decisiones del PPP con reglas editables, vista previa y comparador.
- Pendientes: Los identificadores del libro no se publican; el servidor los toma de la configuración del vivero.; Quedan 16 columnas libres para planes; al agotarse el guardado responde «sin_columnas» y no inserta..

## EXT-GOOGLE-MAIL · Correo de Google mediante MailApp

Ruta de correo del servicio integrado de Apps Script

- Tipo: servicio_externo. Dominio: Infraestructura. Responsable: Responsable autorizado de la configuración de correo.
- Evidencia: codigo. Producción: Ruta presente en fuente; consentimiento, configuración y uso en producción no verificados.
- Entidades: solicitud_correo, acuse_proveedor.
- Fuente de verdad: Proveedor y recibos privados; este atlas no contiene destinatarios ni credenciales.
- Evidencia: Fuente del editor leída el 4-dic-2026; detalle y recibo conservados en el expediente privado. Acredita código presente, no versión publicada ni activación..
- Conexiones: CON-EMD-MAILAPP (GAS-EMD → EXT-GOOGLE-MAIL).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: No inferir conexión, entrega, recepción o aceptación humana desde la presencia del adaptador.

## EXT-MICROSOFT-GRAPH · Microsoft Graph · correo opcional

Adaptador opcional de identidad de remitente y envío de correo

- Tipo: servicio_externo. Dominio: Infraestructura. Responsable: Responsable autorizado de la configuración de correo.
- Evidencia: codigo. Producción: Ruta presente en fuente; consentimiento, configuración y uso en producción no verificados.
- Entidades: solicitud_correo, acuse_proveedor.
- Fuente de verdad: Proveedor y recibos privados; este atlas no contiene destinatarios ni credenciales.
- Evidencia: Fuente del editor leída el 4-dic-2026; detalle y recibo conservados en el expediente privado. Acredita código presente, no versión publicada ni activación..
- Conexiones: CON-EMD-GRAPH-OPTIONAL (GAS-EMD → EXT-MICROSOFT-GRAPH).
- Mejoras: Conservar y verificar alcance antes de ampliar.
- Pendientes: No inferir conexión, entrega, recepción o aceptación humana desde la presencia del adaptador.
