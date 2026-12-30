import express from 'express';
import path from 'node:path';
import { isMac } from 'micropad-sdk/server';
import { Bonjour, Service } from 'bonjour-service';
import { getLocalNetworkIdentity } from './network.ts';
import Electron from 'electron';
import App from './app/app.ts';
import { ShutdownEvent } from './app/events.ts';
const { app: electron, BrowserWindow } = Electron;

const network = await getLocalNetworkIdentity();

const app = new App();

app.express.use(express.static(path.join(import.meta.dirname, '..', 'client', 'dist')));

app.express.get('/plugins', (req, res) => {
  const ids = app.plugins.map(p => p.server.manifest.id);
  res.status(200).json(ids);
});

app.plugins.forEach(plugin => {
  app.express.get(`/plugins/${plugin.server.manifest.id}`, (req, res) => {
    console.info(`Sending client plugins for id ${plugin.server.manifest.id}...`, plugin.client);
    res.status(200)
      .setHeader('Content-Type', 'application/javascript')
      .sendFile(plugin.client);
  });
});


const mdnsReady = new Promise<Service>(resolve => {
  app.httpServer.listen(3000, "0.0.0.0", () => {
    const bonjour = new Bonjour();
    const mdnsService = bonjour.publish({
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
    console.info(`mDNS service running at ${mdnsService.host}`);

    app.on(ShutdownEvent.type, () => {
      mdnsService.stop();
      bonjour.unpublishAll(() => bonjour.destroy());
    });
  });
});

console.info("Running on port 3000");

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
    await app.dispatch(new ShutdownEvent(0, 'Electron quit'));
  });

  if (isMac) {
    electron.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  }
});

app.on(ShutdownEvent.type, () => {
  electron.quit();
});


process.on('SIGINT', () => {
  app.dispatch(new ShutdownEvent(0, 'SIGINT (Ctrl+C)'));
});
process.on('SIGTERM', () => {
  app.dispatch(new ShutdownEvent(0, 'SIGTERM'));
});

// --- Ungraceful errors ---
process.on('uncaughtException', (err) => {
  app.dispatch(new ShutdownEvent(1, 'uncaughtException'));
});

process.on('unhandledRejection', (reason) => {
  app.dispatch(new ShutdownEvent(1, 'unhandledRejection'));
});

