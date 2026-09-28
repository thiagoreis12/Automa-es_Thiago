const fs = require('fs');
const path = require('path');
const config = require('../../config/config');

fs.mkdirSync(config.paths.stateDir, { recursive: true });

function stateFile(name) {
  return path.join(config.paths.stateDir, `${name}.json`);
}

function loadState(name) {
  const file = stateFile(name);
  if (!fs.existsSync(file)) return { downloaded: [] };
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return { downloaded: [] };
  }
}

function saveState(name, state) {
  fs.writeFileSync(stateFile(name), JSON.stringify(state, null, 2));
}

function isDownloaded(name, id) {
  if (config.forceRedownload) return false;
  return loadState(name).downloaded.includes(id);
}

function markDownloaded(name, id) {
  const state = loadState(name);
  if (!state.downloaded.includes(id)) {
    state.downloaded.push(id);
    saveState(name, state);
  }
}

module.exports = { loadState, saveState, isDownloaded, markDownloaded };
