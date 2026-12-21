#!/usr/bin/env node
/**
 * Genera SQL de seed para Cloudflare D1 / SQLite a partir del respaldo
 * (manifest.json + json/). Sin dependencias externas.
 *
 * Uso:
 *   node scripts/build-d1-seed.mjs <carpeta-backup> [salida.sql]
 *
 * Por defecto escribe /tmp/d1-seed.sql. El informe de tamaños va a stderr.
 */

import fs from 'node:fs';
import path from 'node:path';

const D1_ROW_LIMIT = 2 * 1024 * 1024;
const THRESHOLDS = [
  { label: '500 KB', bytes: 500 * 1024 },
  { label: '1 MB', bytes: 1024 * 1024 },
  { label: '2 MB', bytes: D1_ROW_LIMIT },
];

/** Orden seguro respecto de las claves foráneas. */
const TABLES = [
  {
    name: 'secuencias',
    pk: 'nombre',
    columns: ['nombre', 'valor'],
  },
  {
    name: 'zonas',
    pk: 'id',
    columns: ['id', 'orden', 'nombre', 'ancho_max_cm', 'alto_max_cm'],
  },
  {
    name: 'configuracion',
    pk: 'clave',
    columns: ['clave', 'valor'],
    json: ['valor'],
  },
  {
    name: 'clientes',
    pk: 'id',
    columns: [
      'id',
      'nombre',
      'telefono',
      'datos',
      'created_at',
      'updated_at',
      'whatsapp',
      'mail',
    ],
  },
  {
    name: 'cotizaciones',
    pk: 'id',
    columns: [
      'id',
      'numero',
      'solicitud',
      'cliente_id',
      'fecha',
      'validez_dias',
      'datos_cliente',
      'costo_estimado_centavos',
      'matriz_centavos',
      'total_centavos',
      'estado',
      'created_at',
      'updated_at',
      'whatsapp',
      'mail',
    ],
  },
  {
    name: 'pedidos',
    pk: 'id',
    columns: [
      'id',
      'numero',
      'cliente_id',
      'cotizacion_id',
      'fecha',
      'canal',
      'estacionalidad',
      'rubro',
      'contacto',
      'entrega',
      'fecha_sena',
      'fecha_entregado',
      'fecha_cancelado',
      'estado',
      'estado_previo',
      'motivo_cancelacion',
      'matriz_centavos',
      'sena_centavos',
      'costo_centavos',
      'abonado_centavos',
      'total_centavos',
      'pago',
      'notas',
      'puntadas',
      'mockups',
      'created_at',
      'updated_at',
      'medio_pago',
      'medio_pago_final',
      'publicacion_marketplace',
      'anuncio',
    ],
    json: ['mockups'],
  },
  {
    name: 'gastos',
    pk: 'id',
    columns: [
      'id',
      'fecha',
      'tipo',
      'concepto',
      'monto_centavos',
      'pedido_id',
      'notas',
      'created_at',
    ],
  },
  {
    name: 'costos_fijos',
    pk: 'id',
    columns: [
      'id',
      'anio',
      'mes',
      'orden',
      'concepto',
      'monto_centavos',
      'es_depreciacion',
      'ipc_trimestral',
    ],
    bool: ['es_depreciacion', 'ipc_trimestral'],
  },
  {
    name: 'cotizacion_prendas',
    pk: 'id',
    columns: [
      'id',
      'cotizacion_id',
      'orden',
      'tipo_servicio',
      'prenda',
      'cantidad',
      'color',
      'talle',
      'observaciones',
      'seguro_centavos',
    ],
  },
  {
    name: 'cotizacion_lineas',
    pk: 'id',
    columns: [
      'id',
      'prenda_id',
      'orden',
      'ubicacion',
      'tamano_cm',
      'cantidad',
      'precio_centavos',
      'incluye_prenda',
      'descripcion',
    ],
    bool: ['incluye_prenda'],
  },
  {
    name: 'pedido_prendas',
    pk: 'id',
    columns: [
      'id',
      'pedido_id',
      'orden',
      'prenda',
      'prenda_otra',
      'marca',
      'color',
      'color_modo',
      'tipo_servicio',
      'cantidad',
      'nota',
      'grilla',
    ],
    json: ['grilla'],
  },
  {
    name: 'pedido_bordados',
    pk: 'id',
    columns: [
      'id',
      'prenda_id',
      'orden',
      'zona',
      'zona_otra',
      'categoria',
      'ancho_cm',
      'alto_cm',
      'hilos',
      'precio_centavos',
      'nota',
      'imagenes',
    ],
    json: ['imagenes'],
  },
];

function usage() {
  console.error(
    'Uso: node scripts/build-d1-seed.mjs <carpeta-backup> [salida.sql]',
  );
  process.exit(1);
}

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlLiteral(value, { asJson = false, asBool = false } = {}) {
  if (value === null || value === undefined) return 'NULL';
  if (asBool) {
    if (value === true || value === 1 || value === '1' || value === 't' || value === 'true') {
      return '1';
    }
    if (value === false || value === 0 || value === '0' || value === 'f' || value === 'false') {
      return '0';
    }
    throw new Error(`Valor booleano no reconocido: ${JSON.stringify(value)}`);
  }
  if (asJson || typeof value === 'object') {
    return sqlString(JSON.stringify(value));
  }
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Número no finito: ${value}`);
    }
    return String(value);
  }
  return sqlString(value);
}

function storedValueBytes(value, { asJson = false, asBool = false } = {}) {
  if (value === null || value === undefined) return 0;
  if (asBool || typeof value === 'boolean') return 1;
  if (typeof value === 'number') return 8;
  if (asJson || typeof value === 'object') {
    return Buffer.byteLength(JSON.stringify(value), 'utf8');
  }
  return Buffer.byteLength(String(value), 'utf8');
}

function rowPayloadBytes(table, row) {
  const jsonCols = new Set(table.json || []);
  const boolCols = new Set(table.bool || []);
  let total = 0;
  for (const col of table.columns) {
    total += storedValueBytes(row[col], {
      asJson: jsonCols.has(col),
      asBool: boolCols.has(col),
    });
  }
  return total;
}

function findJsonFile(jsonDir, tableName) {
  const candidates = [
    path.join(jsonDir, `public.${tableName}.json`),
    path.join(jsonDir, `${tableName}.json`),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`No se encontró JSON para la tabla ${tableName} en ${jsonDir}`);
}

function loadManifest(backupDir) {
  const manifestPath = path.join(backupDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Falta manifest.json en ${backupDir}`);
  }
  return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

function expectedCount(manifest, tableName) {
  const tables = manifest.tables || [];
  const entry = tables.find(
    (t) => t.table === tableName || t.table === `public.${tableName}`,
  );
  if (!entry) return null;
  return entry.backed_up_rows ?? entry.live_rows ?? null;
}

function formatBytes(n) {
  return `${n} bytes (${(n / 1024).toFixed(1)} KB)`;
}

function main() {
  const backupDir = process.argv[2];
  const outPath = process.argv[3] || '/tmp/d1-seed.sql';
  if (!backupDir) usage();

  const resolvedBackup = path.resolve(backupDir);
  const jsonDir = path.join(resolvedBackup, 'json');
  if (!fs.existsSync(jsonDir)) {
    throw new Error(`Falta la carpeta json/ en ${resolvedBackup}`);
  }

  const manifest = loadManifest(resolvedBackup);
  const lines = [];
  lines.push('-- Seed D1/SQLite generado desde respaldo JSON. No commitear.');
  lines.push('PRAGMA foreign_keys = ON;');
  lines.push('BEGIN;');

  const audit = [];
  const oversized = [];

  for (const table of TABLES) {
    const jsonPath = findJsonFile(jsonDir, table.name);
    const rows = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    if (!Array.isArray(rows)) {
      throw new Error(`${jsonPath} no es un array JSON`);
    }

    const expected = expectedCount(manifest, table.name);
    if (expected !== null && expected !== rows.length) {
      throw new Error(
        `${table.name}: el JSON tiene ${rows.length} filas y manifest.json indica ${expected}`,
      );
    }

    const jsonCols = new Set(table.json || []);
    const boolCols = new Set(table.bool || []);
    let maxBytes = 0;
    let maxPk = null;

    lines.push(`-- ${table.name}: ${rows.length} filas`);

    for (const row of rows) {
      const pk = row[table.pk];
      const bytes = rowPayloadBytes(table, row);
      if (bytes > maxBytes) {
        maxBytes = bytes;
        maxPk = pk;
      }
      for (const threshold of THRESHOLDS) {
        if (bytes > threshold.bytes) {
          oversized.push({
            table: table.name,
            pk,
            bytes,
            threshold: threshold.label,
          });
        }
      }

      const values = table.columns.map((col) =>
        sqlLiteral(row[col], {
          asJson: jsonCols.has(col),
          asBool: boolCols.has(col),
        }),
      );
      lines.push(
        `INSERT INTO ${table.name} (${table.columns.join(', ')}) VALUES (${values.join(', ')});`,
      );
    }

    audit.push({
      table: table.name,
      rows: rows.length,
      maxBytes,
      maxPk,
    });
  }

  lines.push('COMMIT;');
  lines.push('');

  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');

  const report = [];
  report.push(`Seed escrito en ${path.resolve(outPath)}`);
  report.push(`Límite D1 por fila: ${D1_ROW_LIMIT} bytes (2 MB)`);
  report.push('Máximo por tabla (payload de columnas almacenadas):');
  for (const item of audit) {
    report.push(
      `  ${item.table}: ${item.rows} filas, max ${formatBytes(item.maxBytes)} (pk=${item.maxPk})`,
    );
  }

  const uniqueOver = [];
  const seen = new Set();
  for (const item of oversized) {
    const key = `${item.table}:${item.pk}:${item.threshold}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueOver.push(item);
  }

  if (uniqueOver.length === 0) {
    report.push('Ninguna fila supera 500 KB, 1 MB ni 2 MB.');
  } else {
    report.push('Filas que superan umbrales:');
    for (const item of uniqueOver) {
      report.push(
        `  ${item.table} pk=${item.pk} ${formatBytes(item.bytes)} > ${item.threshold}`,
      );
    }
  }

  const overLimit = uniqueOver.filter((item) => item.bytes > D1_ROW_LIMIT);
  if (overLimit.length > 0) {
    report.push(
      `ERROR: ${overLimit.length} fila(s) superan el límite de 2 MB de Cloudflare D1.`,
    );
  }

  console.error(report.join('\n'));
  if (overLimit.length > 0) process.exit(2);
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
