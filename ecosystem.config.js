const fs = require('node:fs');
const path = require('node:path');

const windowsRuntime = path.join(__dirname, '.runtime', 'node-v24.20.0-win-x64', 'node.exe');
const interpreter = process.platform === 'win32' && fs.existsSync(windowsRuntime)
  ? windowsRuntime
  : process.execPath;

module.exports = {
  apps: [{
    name: 'avali',
    script: 'app.js',
    cwd: __dirname,
    interpreter,
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    restart_delay: 3000,
    watch: false,
    max_memory_restart: '2G',
    env: {
      NODE_ENV: 'production',
      PORT: 5000,
      HOST: '127.0.0.1'
    },
    error_file: 'logs/err.log',
    out_file: 'logs/out.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss'
  }]
};

