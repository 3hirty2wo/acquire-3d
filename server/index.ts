import cors from 'cors';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { Server } from 'socket.io';
import { RoomManager } from './roomManager';

const PORT = Number(process.env.PORT || 3000);
const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'acquire-3d', timestamp: Date.now() });
});

// 生产模式托管前端打包产物（兼容 tsx 开发路径与 esbuild 打包后 dist/server.cjs 路径）
const candidatePublicDirs = [
  path.resolve(__dirname, 'public'),
  path.resolve(__dirname, '../dist/public'),
  path.resolve(process.cwd(), 'dist/public'),
];
const publicDir = candidatePublicDirs.find((dir) => fs.existsSync(path.join(dir, 'index.html')));

if (publicDir) {
  app.use(express.static(publicDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.send('Acquire 3D 服务端运行中。开发请访问 Vite 前端 http://localhost:5173，生产请先运行 npm run build。');
  });
}

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
  },
});

const roomManager = new RoomManager(io);
io.on('connection', (socket) => {
  roomManager.registerSocket(socket);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Acquire 3D] 服务已启动: http://localhost:${PORT}`);
  if (publicDir) {
    console.log(`[Acquire 3D] 已挂载前端静态资源: ${publicDir}`);
  }
});

process.on('SIGINT', () => {
  roomManager.dispose();
  server.close(() => process.exit(0));
});
