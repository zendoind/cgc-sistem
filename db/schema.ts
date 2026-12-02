import { integer, pgTable, uuid } from 'drizzle-orm/pg-core';

export const cotizacionesEmitidas = pgTable('cotizaciones_emitidas', {
  solicitud: uuid().primaryKey(),
  numero: integer().notNull().unique(),
});
