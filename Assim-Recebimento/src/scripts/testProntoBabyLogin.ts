import { loadCompanies, getCompanyById } from '../config/companies.js';
import { AssimClient } from '../services/AssimClient.js';

loadCompanies();
const targets: [string, string][] = [
  ['PB', 'PB'],
  ['REM', 'REM'],
  ['IEP', 'IEP'],
  ['Barra', 'BARRA'],
  ['Prosil', 'PROSIL'],
  ['CPL', 'CPLFILIAL'],
  ['PB-HC', 'HCPB'],
];

for (const [unit, id] of targets) {
  const c = getCompanyById(id);
  if (!c) {
    console.log(`FAIL|${unit}||nao encontrado`);
    continue;
  }
  try {
    await new AssimClient(c).login();
    console.log(`OK|${unit}|${c.credenciado}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.log(`FAIL|${unit}|${c.credenciado}|${msg}`);
  }
}
