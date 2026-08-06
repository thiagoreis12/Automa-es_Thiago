const fs = require('fs');
const path = require('path');

function derivarId(name) {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function loadCompanies() {
  const file = path.join(__dirname, 'companies.local.json');
  if (!fs.existsSync(file)) {
    throw new Error(
      'companies.local.json não encontrado. Copie companies.local.example.json para companies.local.json e preencha.'
    );
  }

  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(raw)) throw new Error('companies.local.json deve ser um array de empresas.');

  const empresas = raw
    .filter((e) => e && e.name && e.usuario && e.senha)
    .map((e) => ({
      id: (e.id || derivarId(e.name)).toLowerCase(),
      name: e.name,
      usuario: e.usuario,
      senha: e.senha,
    }));

  if (empresas.length === 0) {
    throw new Error('Nenhuma empresa válida em companies.local.json (precisa de name/usuario/senha).');
  }

  return empresas;
}

function getCompanyById(empresas, id) {
  return empresas.find((e) => e.id === id.toLowerCase());
}

module.exports = { loadCompanies, getCompanyById };
