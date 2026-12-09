import { gastoParaApi, interpretarHojas, pedidoParaApi } from '/planilla.js';

function hojasDesdeArray(buffer) {
  const libro = XLSX.read(buffer, { type: 'array', cellDates: true });
  return libro.SheetNames.map(nombre => ({
    nombre,
    filas: XLSX.utils.sheet_to_json(libro.Sheets[nombre], { header: 1, defval: null, raw: true, blankrows: true }),
  }));
}

window.cgcPlanilla = {
  leer(buffer, archivo) {
    const resultado = interpretarHojas(hojasDesdeArray(buffer), { archivo });
    return {
      informe: resultado.informe,
      pedidos: resultado.pedidos.map(pedidoParaApi),
      gastos: resultado.gastos.map(gastoParaApi),
    };
  },
};
