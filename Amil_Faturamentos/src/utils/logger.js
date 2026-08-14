const fs = require('fs');
const path = require('path');
const config = require('../../config/config');

const logFile = path.join(
  config.paths.logsDir,
  `execucao-${new Date().toISOString().slice(0, 10)}.log`
);

function write(level, message) {
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] [${level}] ${message}`;
  console.log(line);
  fs.appendFile(logFile, line + '\n', () => {});
}

module.exports = {
  info: (message) => write('INFO', message),
  warn: (message) => write('WARN', message),
  error: (message) => write('ERROR', message),
  success: (message) => write('OK', message),
};
