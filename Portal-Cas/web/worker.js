/** Web Worker — monta fila de janelas sem bloquear a UI */

function parseBr(s) {
  const [d, m, y] = s.split('/').map(Number);
  return new Date(y, m - 1, d);
}

function fmtBr(d) {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function fatiarPeriodo(inicioBr, fimBr, maxDias = 90) {
  const out = [];
  let cur = parseBr(inicioBr);
  const end = parseBr(fimBr);
  while (cur <= end) {
    const chunkEnd = new Date(cur);
    chunkEnd.setDate(chunkEnd.getDate() + maxDias - 1);
    const fimChunk = chunkEnd > end ? end : chunkEnd;
    out.push({ inicio: fmtBr(cur), fim: fmtBr(fimChunk) });
    const next = new Date(fimChunk);
    next.setDate(next.getDate() + 1);
    cur = next;
  }
  return out;
}

function fatiarPorMes(inicioBr, fimBr) {
  const out = [];
  const start = parseBr(inicioBr);
  const end = parseBr(fimBr);
  let year = start.getFullYear();
  let month = start.getMonth();
  while (new Date(year, month, 1) <= end) {
    const monthStart = new Date(year, month, 1);
    const monthEnd = new Date(year, month + 1, 0);
    const ini = monthStart < start ? start : monthStart;
    const fim = monthEnd > end ? end : monthEnd;
    if (ini <= fim) out.push({ inicio: fmtBr(ini), fim: fmtBr(fim) });
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }
  return out;
}

let queue = [];

self.onmessage = (ev) => {
  const { type, payload } = ev.data;

  if (type === 'buildQueue') {
    const { operadoras, inicio, fim, tipo } = payload;
    queue = [];

    for (const op of operadoras) {
      for (const un of op.unidades) {
        if (tipo === 'all' || tipo === 'extrato' || tipo === 'pagamento') {
          for (const j of fatiarPeriodo(inicio, fim, 90)) {
            queue.push({
              id: `pag-${op.id}-${un.id}-${j.inicio}-${j.fim}`,
              label: `Pagamento · ${op.name} / ${j.inicio} → ${j.fim}`,
              status: 'pending',
            });
          }
        }
        if (tipo === 'all' || tipo === 'extrato' || tipo === 'analise') {
          for (const j of fatiarPeriodo(inicio, fim, 90)) {
            queue.push({
              id: `ana-${op.id}-${un.id}-${j.inicio}-${j.fim}`,
              label: `Analise de Conta · ${op.name} / ${j.inicio} → ${j.fim}`,
              status: 'pending',
            });
          }
        }
        if (tipo === 'all' || tipo === 'faturamento') {
          for (const j of fatiarPorMes(inicio, fim)) {
            queue.push({
              id: `fat-${op.id}-${un.id}-${j.inicio}-${j.fim}`,
              label: `Faturamento · ${op.name} / ${j.inicio} → ${j.fim}`,
              status: 'pending',
            });
          }
        }
      }
    }

    postMessage({ type: 'queue', payload: queue });
    postMessage({ type: 'progress', payload: { done: 0, total: queue.length, percent: 0 } });
  }

  if (type === 'complete') {
    queue = queue.map((q) => ({ ...q, status: 'done' }));
    postMessage({ type: 'queue', payload: queue });
    postMessage({ type: 'progress', payload: { done: queue.length, total: queue.length, percent: 100 } });
  }
};
