export function pesosACentavos(valor) {
  return Math.max(0, Math.round((Number(valor) || 0) * 100));
}

export function centavosAPesos(valor) {
  return (Number(valor) || 0) / 100;
}

export function hoyTucuman(fecha = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Tucuman' }).format(fecha);
}

export function fechaONull(valor) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(valor || '')) ? valor : null;
}
