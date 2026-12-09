import { readFile } from 'node:fs/promises';
import XLSX from 'xlsx';

export function hojasDesdeBuffer(buffer) {
  const libro = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  return libro.SheetNames.map(nombre => ({
    nombre,
    filas: XLSX.utils.sheet_to_json(libro.Sheets[nombre], { header: 1, defval: null, raw: true, blankrows: true }),
  }));
}

export async function hojasDesdeArchivo(ruta) {
  return hojasDesdeBuffer(await readFile(ruta));
}
