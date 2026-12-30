// Launches the built HI desktop shell. Clears ELECTRON_RUN_AS_NODE, which some
// environments set and which would force Electron to run as plain Node.
import { spawn } from 'node:child_process';
import electronPath from 'electron';

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electronPath, ['.'], { stdio: 'inherit', env });
child.on('exit', (code) => process.exit(code ?? 0));
