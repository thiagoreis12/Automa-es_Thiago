/** Web Worker — monta fila de janelas de 90 dias sem bloquear a UI */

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

let queue = [];

self.onmessage = (ev) => {
  const { type, payload } = ev.data;

  if (type === 'buildQueue') {
    const { operadoras, inicio, fim } = payload;
    const janelas = fatiarPeriodo(inicio, fim, 90);
    queue = [];

    for (const op of operadoras) {
      for (const un of op.unidades) {
        for (const j of janelas) {
          queue.push({
            id: `${op.id}-${un.id}-${j.inicio}-${j.fim}`,
            label: `${op.name} / ${un.id} / ${j.inicio} → ${j.fim}`,
            status: 'pending',
          });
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
