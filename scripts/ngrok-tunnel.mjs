import 'dotenv/config';
import { spawn } from 'node:child_process';

const parsedPort = Number.parseInt(process.env.PORT ?? '8000', 10);
const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 8000;
const authtoken = process.env.NGROK_AUTHTOKEN?.trim();

const args = ['http', String(port)];

if (authtoken) {
  args.push('--authtoken', authtoken);
}

const ngrokProcess = spawn('ngrok', args, {
  stdio: 'inherit',
  env: process.env,
});

const shutdown = () => {
  if (!ngrokProcess.killed) {
    ngrokProcess.kill('SIGINT');
  }
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

ngrokProcess.once('error', (error) => {
  console.error('Failed to start ngrok tunnel');
  console.error(error);
  process.exit(1);
});

ngrokProcess.once('exit', (code, signal) => {
  if (signal) {
    process.exit(0);
  }

  process.exit(code ?? 0);
});
