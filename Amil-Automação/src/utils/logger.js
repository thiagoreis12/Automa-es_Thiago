const fs = require('fs');
const path = require('path');
const config = require('../../config/config');

fs.mkdirSync(config.paths.logsDir, { recursive: true });

const logFile = path.join(
  config.paths.logsDir,
  `execucao-${new Date().toISOString().slice(0, 10)}.log`
);

let onMessage = null;

function setMessageHandler(handler) {
  onMessage = handler;
}

function write(level, message) {
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] [${level}] ${message}`;

  console.log(line);
  fs.appendFile(logFile, line + '\n', () => {});

  if (onMessage) {
    onMessage({ level, message, timestamp });
  }
}

module.exports = {
  setMessageHandler,
  info: (message) => write('INFO', message),
  warn: (message) => write('WARN', message),
  error: (message) => write('ERROR', message),
  success: (message) => write('OK', message),
};
