import { loadAcessos, getAcessoById } from '../config/companies.js';
import { LeveClient } from '../services/LeveClient.js';

const targets: [string, string][] = [
  ['PB', 'pb'],
  ['CPL', 'cpl'],
  ['CPL Filial', 'cpl-filial'],
  ['Prosil', 'prosil'],
  ['IEP', 'iep'],
  ['Barra', 'barra'],
];

for (const [unit, id] of targets) {
  const a = getAcessoById(loadAcessos(), id);
  if (!a) {
    console.log(`FAIL|${unit}||nao encontrado`);
    continue;
  }
  try {
    await new LeveClient(a).login();
    console.log(`OK|${unit}|${a.usuario}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.log(`FAIL|${unit}|${a.usuario}|${msg}`);
  }
}
