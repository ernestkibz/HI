// Starts the Vite dev server and then the Electron shell against it.
import { spawn } from 'node:child_process';
import electronPath from 'electron';

const vite = spawn('bun', ['run', 'dev'], { stdio: 'inherit', shell: process.platform === 'win32' });

const env = { ...process.env, HI_DEV_SERVER_URL: 'http://localhost:3000' };
delete env.ELECTRON_RUN_AS_NODE;

const wait = setInterval(() => {
  fetch('http://localhost:3000')
    .then(() => {
      clearInterval(wait);
      spawn(electronPath, ['.'], { stdio: 'inherit', env });
    })
    .catch(() => {
      /* dev server not up yet */
    });
}, 1000);
