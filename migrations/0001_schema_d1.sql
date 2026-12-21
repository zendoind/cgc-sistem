-- CGC Bordados: esquema SQLite / Cloudflare D1.
-- Traducido desde el respaldo cgc-bordados/schema.sql (12 tablas + 2 vistas).
-- Tipos: bigint/identity -> INTEGER; timestamptz/date/uuid/jsonb -> TEXT;
-- boolean -> INTEGER 0/1; numeric -> REAL.
-- Activar claves foráneas al cargar: PRAGMA foreign_keys = ON;

PRAGMA foreign_keys = ON;

CREATE TABLE secuencias (
  nombre TEXT PRIMARY KEY,
  valor INTEGER NOT NULL
);

CREATE TABLE clientes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  nombre_clave TEXT GENERATED ALWAYS AS (lower(trim(nombre))) STORED,
  telefono TEXT NOT NULL DEFAULT '',
  datos TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  whatsapp TEXT NOT NULL DEFAULT '',
  mail TEXT NOT NULL DEFAULT '',
  CONSTRAINT clientes_nombre_no_vacio CHECK (length(trim(nombre)) > 0),
  CONSTRAINT clientes_nombre_telefono_unicos UNIQUE (nombre_clave, telefono)
);

CREATE TABLE cotizaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  numero INTEGER NOT NULL,
  solicitud TEXT NOT NULL,
  cliente_id INTEGER REFERENCES clientes (id) ON DELETE SET NULL,
  fecha TEXT NOT NULL,
  validez_dias INTEGER NOT NULL DEFAULT 5,
  datos_cliente TEXT NOT NULL DEFAULT '',
  costo_estimado_centavos INTEGER,
  matriz_centavos INTEGER NOT NULL DEFAULT 0,
  total_centavos INTEGER NOT NULL DEFAULT 0,
  estado TEXT NOT NULL DEFAULT 'emitida',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  whatsapp TEXT NOT NULL DEFAULT '',
  mail TEXT NOT NULL DEFAULT '',
  CONSTRAINT cotizaciones_numero_unico UNIQUE (numero),
  CONSTRAINT cotizaciones_solicitud_unica UNIQUE (solicitud),
  CONSTRAINT cotizaciones_numero_positivo CHECK (numero > 0),
  CONSTRAINT cotizaciones_validez_positiva CHECK (validez_dias > 0),
  CONSTRAINT cotizaciones_matriz_no_negativa CHECK (matriz_centavos >= 0),
  CONSTRAINT cotizaciones_total_no_negativo CHECK (total_centavos >= 0),
  CONSTRAINT cotizaciones_costo_no_negativo CHECK (
    costo_estimado_centavos IS NULL OR costo_estimado_centavos >= 0
  ),
  CONSTRAINT cotizaciones_estado_valido CHECK (estado IN ('emitida', 'convertida'))
);

CREATE INDEX cotizaciones_cliente_id_idx ON cotizaciones (cliente_id);
CREATE INDEX cotizaciones_fecha_idx ON cotizaciones (fecha);
CREATE INDEX cotizaciones_estado_idx ON cotizaciones (estado);
CREATE INDEX cotizaciones_mail_idx ON cotizaciones (mail) WHERE mail <> '';

CREATE TABLE cotizacion_prendas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cotizacion_id INTEGER NOT NULL REFERENCES cotizaciones (id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  tipo_servicio TEXT NOT NULL,
  prenda TEXT NOT NULL,
  cantidad INTEGER NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  talle TEXT NOT NULL DEFAULT '',
  observaciones TEXT NOT NULL DEFAULT '',
  seguro_centavos INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT cotizacion_prendas_orden_unico UNIQUE (cotizacion_id, orden),
  CONSTRAINT cotizacion_prendas_tipo_valido CHECK (tipo_servicio IN ('propia', 'tercero')),
  CONSTRAINT cotizacion_prendas_prenda_no_vacia CHECK (length(trim(prenda)) > 0),
  CONSTRAINT cotizacion_prendas_cantidad_positiva CHECK (cantidad > 0),
  CONSTRAINT cotizacion_prendas_seguro_no_negativo CHECK (seguro_centavos >= 0)
);

CREATE INDEX cotizacion_prendas_cotizacion_id_idx ON cotizacion_prendas (cotizacion_id);

CREATE TABLE cotizacion_lineas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prenda_id INTEGER NOT NULL REFERENCES cotizacion_prendas (id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  ubicacion TEXT NOT NULL DEFAULT '',
  tamano_cm REAL,
  cantidad INTEGER NOT NULL,
  precio_centavos INTEGER NOT NULL DEFAULT 0,
  incluye_prenda INTEGER NOT NULL DEFAULT 0,
  descripcion TEXT NOT NULL DEFAULT '',
  CONSTRAINT cotizacion_lineas_orden_unico UNIQUE (prenda_id, orden),
  CONSTRAINT cotizacion_lineas_cantidad_no_negativa CHECK (cantidad >= 0),
  CONSTRAINT cotizacion_lineas_precio_no_negativo CHECK (precio_centavos >= 0),
  CONSTRAINT cotizacion_lineas_tamano_positivo CHECK (tamano_cm IS NULL OR tamano_cm > 0),
  CONSTRAINT cotizacion_lineas_incluye_prenda_bool CHECK (incluye_prenda IN (0, 1))
);

CREATE INDEX cotizacion_lineas_prenda_id_idx ON cotizacion_lineas (prenda_id);

CREATE TABLE pedidos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  numero INTEGER NOT NULL,
  cliente_id INTEGER NOT NULL REFERENCES clientes (id),
  cotizacion_id INTEGER REFERENCES cotizaciones (id) ON DELETE SET NULL,
  fecha TEXT NOT NULL,
  canal TEXT NOT NULL DEFAULT 'Presencial',
  estacionalidad TEXT NOT NULL DEFAULT '',
  rubro TEXT NOT NULL DEFAULT '',
  contacto TEXT,
  entrega TEXT,
  fecha_sena TEXT,
  fecha_entregado TEXT,
  fecha_cancelado TEXT,
  estado TEXT NOT NULL DEFAULT 'Pendiente',
  estado_previo TEXT,
  motivo_cancelacion TEXT NOT NULL DEFAULT '',
  matriz_centavos INTEGER NOT NULL DEFAULT 0,
  sena_centavos INTEGER NOT NULL DEFAULT 0,
  costo_centavos INTEGER NOT NULL DEFAULT 0,
  abonado_centavos INTEGER NOT NULL DEFAULT 0,
  total_centavos INTEGER NOT NULL DEFAULT 0,
  pago TEXT NOT NULL DEFAULT 'pendiente',
  notas TEXT NOT NULL DEFAULT '',
  puntadas INTEGER NOT NULL DEFAULT 0,
  mockups TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  medio_pago TEXT NOT NULL DEFAULT '',
  medio_pago_final TEXT NOT NULL DEFAULT '',
  publicacion_marketplace TEXT NOT NULL DEFAULT '',
  anuncio TEXT,
  CONSTRAINT pedidos_numero_unico UNIQUE (numero),
  CONSTRAINT pedidos_cotizacion_unica UNIQUE (cotizacion_id),
  CONSTRAINT pedidos_numero_positivo CHECK (numero > 0),
  CONSTRAINT pedidos_estado_valido CHECK (
    estado IN ('Pendiente', 'En taller', 'Listo', 'Entregado', 'Cancelado')
  ),
  CONSTRAINT pedidos_pago_valido CHECK (pago IN ('pagado', 'parcial', 'pendiente', 'sena')),
  CONSTRAINT pedidos_medio_pago_valido CHECK (
    medio_pago IN ('', 'efectivo', 'transferencia', 'tarjeta')
  ),
  CONSTRAINT pedidos_medio_pago_final_valido CHECK (
    medio_pago_final IN ('', 'efectivo', 'transferencia', 'tarjeta')
  ),
  CONSTRAINT pedidos_montos_no_negativos CHECK (
    matriz_centavos >= 0 AND sena_centavos >= 0 AND costo_centavos >= 0
    AND abonado_centavos >= 0 AND total_centavos >= 0 AND puntadas >= 0
  )
);

CREATE INDEX pedidos_cliente_id_idx ON pedidos (cliente_id);
CREATE INDEX pedidos_estado_idx ON pedidos (estado);
CREATE INDEX pedidos_fecha_idx ON pedidos (fecha);
CREATE INDEX pedidos_pago_idx ON pedidos (pago);
CREATE INDEX pedidos_canal_idx ON pedidos (canal);
CREATE INDEX pedidos_entregados_impagos_idx
  ON pedidos (fecha_entregado)
  WHERE estado = 'Entregado' AND pago <> 'pagado';

CREATE TABLE pedido_prendas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id INTEGER NOT NULL REFERENCES pedidos (id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  prenda TEXT NOT NULL,
  prenda_otra TEXT NOT NULL DEFAULT '',
  marca TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  color_modo TEXT NOT NULL DEFAULT 'A elección',
  tipo_servicio TEXT NOT NULL DEFAULT 'tercero',
  cantidad INTEGER NOT NULL DEFAULT 1,
  nota TEXT NOT NULL DEFAULT '',
  grilla TEXT NOT NULL DEFAULT '[]',
  CONSTRAINT pedido_prendas_orden_unico UNIQUE (pedido_id, orden),
  CONSTRAINT pedido_prendas_tipo_valido CHECK (tipo_servicio IN ('propia', 'tercero')),
  CONSTRAINT pedido_prendas_cantidad_positiva CHECK (cantidad > 0)
);

CREATE INDEX pedido_prendas_pedido_id_idx ON pedido_prendas (pedido_id);

CREATE TABLE pedido_bordados (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prenda_id INTEGER NOT NULL REFERENCES pedido_prendas (id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  zona TEXT NOT NULL,
  zona_otra TEXT NOT NULL DEFAULT '',
  categoria TEXT NOT NULL DEFAULT 'Catálogo',
  ancho_cm REAL,
  alto_cm REAL,
  hilos TEXT NOT NULL DEFAULT '',
  precio_centavos INTEGER NOT NULL DEFAULT 0,
  nota TEXT NOT NULL DEFAULT '',
  imagenes TEXT NOT NULL DEFAULT '[]',
  CONSTRAINT pedido_bordados_orden_unico UNIQUE (prenda_id, orden),
  CONSTRAINT pedido_bordados_precio_no_negativo CHECK (precio_centavos >= 0)
);

CREATE INDEX pedido_bordados_prenda_id_idx ON pedido_bordados (prenda_id);

CREATE TABLE gastos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha TEXT NOT NULL,
  tipo TEXT NOT NULL,
  concepto TEXT NOT NULL,
  monto_centavos INTEGER NOT NULL,
  pedido_id INTEGER REFERENCES pedidos (id) ON DELETE SET NULL,
  notas TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT gastos_tipo_valido CHECK (tipo IN ('materiales', 'mano_de_obra', 'envio', 'otro')),
  CONSTRAINT gastos_concepto_no_vacio CHECK (length(trim(concepto)) > 0),
  CONSTRAINT gastos_monto_no_negativo CHECK (monto_centavos >= 0)
);

CREATE INDEX gastos_fecha_idx ON gastos (fecha);
CREATE INDEX gastos_pedido_id_idx ON gastos (pedido_id);
CREATE INDEX gastos_tipo_idx ON gastos (tipo);

CREATE TABLE costos_fijos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  anio INTEGER NOT NULL,
  mes INTEGER NOT NULL,
  orden INTEGER NOT NULL,
  concepto TEXT NOT NULL DEFAULT '',
  monto_centavos INTEGER NOT NULL DEFAULT 0,
  es_depreciacion INTEGER NOT NULL DEFAULT 0,
  ipc_trimestral INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT costos_fijos_periodo_orden_unico UNIQUE (anio, mes, orden),
  CONSTRAINT costos_fijos_mes_valido CHECK (mes BETWEEN 1 AND 12),
  CONSTRAINT costos_fijos_monto_no_negativo CHECK (monto_centavos >= 0),
  CONSTRAINT costos_fijos_es_depreciacion_bool CHECK (es_depreciacion IN (0, 1)),
  CONSTRAINT costos_fijos_ipc_trimestral_bool CHECK (ipc_trimestral IN (0, 1))
);

CREATE INDEX costos_fijos_periodo_idx ON costos_fijos (anio, mes);

CREATE TABLE zonas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  orden INTEGER NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  ancho_max_cm REAL,
  alto_max_cm REAL,
  CONSTRAINT zonas_nombre_no_vacio CHECK (length(trim(nombre)) > 0),
  CONSTRAINT zonas_medidas_no_negativas CHECK (
    (ancho_max_cm IS NULL OR ancho_max_cm >= 0)
    AND (alto_max_cm IS NULL OR alto_max_cm >= 0)
  )
);

CREATE TABLE configuracion (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

-- SQLite no permite asignar NEW.col en BEFORE UPDATE; el trigger AFTER
-- reescribe updated_at. WHEN evita recursión si recursive_triggers está activo.
CREATE TRIGGER clientes_updated_at
AFTER UPDATE ON clientes
FOR EACH ROW
WHEN NEW.updated_at IS OLD.updated_at
BEGIN
  UPDATE clientes
     SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
   WHERE id = NEW.id;
END;

CREATE TRIGGER cotizaciones_updated_at
AFTER UPDATE ON cotizaciones
FOR EACH ROW
WHEN NEW.updated_at IS OLD.updated_at
BEGIN
  UPDATE cotizaciones
     SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
   WHERE id = NEW.id;
END;

CREATE TRIGGER pedidos_updated_at
AFTER UPDATE ON pedidos
FOR EACH ROW
WHEN NEW.updated_at IS OLD.updated_at
BEGIN
  UPDATE pedidos
     SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
   WHERE id = NEW.id;
END;

-- America/Argentina/Tucuman es UTC-3 todo el año.
CREATE VIEW cotizaciones_vencidas AS
SELECT
  k.numero,
  c.nombre AS cliente,
  k.fecha,
  k.validez_dias,
  k.total_centavos
FROM cotizaciones k
LEFT JOIN clientes c ON c.id = k.cliente_id
WHERE k.estado = 'emitida'
  AND date(k.fecha, '+' || k.validez_dias || ' days') < date('now', '-3 hours')
  AND NOT EXISTS (
    SELECT 1 FROM pedidos p WHERE p.cotizacion_id = k.id
  );

CREATE VIEW cuentas_por_cobrar AS
SELECT
  p.numero,
  c.nombre AS cliente,
  c.telefono,
  p.fecha_entregado,
  p.total_centavos,
  p.abonado_centavos,
  (p.total_centavos - p.abonado_centavos) AS saldo_centavos,
  p.pago
FROM pedidos p
JOIN clientes c ON c.id = p.cliente_id
WHERE p.estado = 'Entregado'
  AND p.pago <> 'pagado'
  AND p.total_centavos > p.abonado_centavos;
