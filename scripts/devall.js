// Запускает express (3000) и vite (5173) одной командой; Ctrl+C останавливает обоих.
import { spawn } from 'node:child_process'

const children = [
  { name: 'server', p: spawn('node', ['--env-file=.env', 'server.js'], { stdio: 'inherit' }) },
  { name: 'vite', p: spawn('npx', ['vite'], { stdio: 'inherit' }) },
]

function shutdown(sig) {
  for (const c of children) { try { c.p.kill(sig) } catch {} }
  process.exit(0)
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => shutdown(sig))
for (const c of children) c.p.on('exit', (code) => {
  console.error(`\n[devall] ${c.name} завершил работу (код ${code}), останавливаю второй сервер`)
  shutdown('SIGTERM')
})
