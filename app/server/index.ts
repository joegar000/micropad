import express, { type Express } from 'express';
import path from 'node:path';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { plugins } from './plugins/loader.ts';
import { syncedDoc, serverSignalGenerator, isMac } from 'micropad-sdk/server';
import { singleflight } from 'micropad-sdk/shared';
import { DB } from './db/db.ts';
import { bindMap } from '@joegar000/y-json';
import { mobxify } from '@joegar000/y-json/mobx';
import { Bonjour, Service } from 'bonjour-service';
import { getLocalNetworkIdentity } from './network/address.ts';
import Electron from 'electron';
const { app: electron, BrowserWindow } = Electron;

const app: Express = express();

app.use(express.static(path.join(import.meta.dirname, '..', 'client', 'dist')));

const httpServer = createServer(app);
const io = new Server(httpServer);

const doc = syncedDoc(io);

const getSignal = serverSignalGenerator(io);

const db = DB.getSynced(doc);

app.get('/plugins', (req, res) => {
  const ids = plugins.map(p => p.server.manifest.id);
  res.status(200).json(ids);
});

for (const plugin of plugins) {
  plugin.server.init({
    preservedState: db.pluginState,
    runtimeState: mobxify(bindMap(doc.getMap(plugin.server.manifest.id))),
    signal: getSignal(plugin.server.manifest.id)
  });
  app.get(`/plugins/${plugin.server.manifest.id}`, (req, res) => {
    console.info(`Sending client plugins for id ${plugin.server.manifest.id}...`, plugin.client);
    res.status(200)
      .setHeader('Content-Type', 'application/javascript')
      .sendFile(plugin.client);
  });
}

const network = await getLocalNetworkIdentity();
const bonjour = new Bonjour();
let mdnsService: Service;
const mdnsReady = new Promise<Service>(resolve => {
  httpServer.listen(3000, "0.0.0.0", () => {
    mdnsService = bonjour.publish({
      name: "Micropad",
      type: "micropad",
      protocol: "tcp",
      host: network.mdnsHost,
      port: 3000,
      txt: {
        path: "/",
        protocol: "http",
        url: `http://${network.mdnsHost}:3000`.toString(),
        fallbackUrl: `http://${network.localIp}:3000`.toString(),
        version: "1",
      },
    });
    resolve(mdnsService);
    console.log(`mDNS service running at ${mdnsService.host}`);
});
});

console.info("Running on port 3000");

const cleanup = singleflight(async (reason: string, exitCode: number, err?: unknown) => {
  if (err) {
    console.error(`[Fatal] Shutting down due to ${reason}:`, err);
  } else {
    console.log(`[Shutdown] Received ${reason}. Cleaning up...`);
  }

  // 2. Failsafe: force-exit if cleanup hangs (e.g., stuck keep-alive sockets)
  const forceExitTimer = setTimeout(() => {
    console.error('[Shutdown] Cleanup timed out after 10s. Forcing exit.');
    process.exit(1);
  }, 10000);
  // Don't let this timer keep the event loop alive if cleanup finishes early
  forceExitTimer.unref();

  try {
    console.log('[Shutdown] Cleaning up...')
    electron?.quit();
    mdnsService?.stop();
    bonjour.unpublishAll(() => bonjour.destroy());
    httpServer.close();
    console.log('[Shutdown] Cleanup complete.');
    process.exit(exitCode);
  } catch (cleanupErr) {
    console.error('[Shutdown] Error during cleanup:', cleanupErr);
    process.exit(1);
  }
});

process.on('SIGINT', () => cleanup('SIGINT (Ctrl+C)', 0));
process.on('SIGTERM', () => cleanup('SIGTERM', 0));

// --- Ungraceful errors ---
process.on('uncaughtException', (err) => {
  cleanup('uncaughtException', 1, err);
});

process.on('unhandledRejection', (reason) => {
  cleanup('unhandledRejection', 1, reason);
});

electron.whenReady().then(() => mdnsReady).then(() => {
  function createWindow() {
    const window = new BrowserWindow({
      width: 800,
      height: 600
    });
    window.loadURL(`http://127.0.0.1:3000`);
  }

  electron.on('window-all-closed', () => {
    if (!isMac) {
      electron.quit();
    }
  });

  electron.on('will-quit', async () => {
    await cleanup('Electron quit', 0);
  });

  if (isMac) {
    electron.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  }
});

