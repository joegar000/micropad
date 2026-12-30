import express, { type Express } from "express";
import { createServer } from 'http';
import { Server } from 'socket.io';
import { DB, type Schema } from "./db/db.ts";
import { plugins, type PluginBundle } from "./plugins.ts";
import { syncedDoc, serverSignalGenerator } from "micropad-sdk/server";
import { bindMap } from "@joegar000/y-json";
import { mobxify } from "@joegar000/y-json/mobx";
import { AppEvent, ShutdownEvent } from "./events.ts";
import { Mutex } from "es-toolkit";
import { DefaultMap } from "../util/defaultmap.ts";

type MaybePromise<T> = T | Promise<T>;

class App {
  express: Express;
  httpServer: ReturnType<typeof createServer>;
  io: Server;
  db: Schema;
  plugins: PluginBundle[];
  private listeners: DefaultMap<string, Set<(e: Event) => MaybePromise<void>>>;
  private eventMutexes: DefaultMap<string, Mutex>;

  constructor() {
    this.express = express();
    this.httpServer = createServer(this.express);
    this.io = new Server(this.httpServer);
    const doc = syncedDoc(this.io);
    this.db = DB.getSynced(doc);
    this.plugins = plugins;
    const getSignal = serverSignalGenerator(this.io);
    this.plugins.forEach((plugin) => {
      plugin.server.init({
        preservedState: this.db.pluginState,
        runtimeState: mobxify(bindMap(doc.getMap(plugin.server.manifest.id))),
        signal: getSignal(plugin.server.manifest.id)
      });
    });
    this.listeners = new DefaultMap(() => new Set());
    this.eventMutexes = new DefaultMap(() => new Mutex());

    this.on(ShutdownEvent.type, () => {
      this.httpServer.close();
    });
  }

  on(type: string, cb: (event: Event) => MaybePromise<void>) {
    this.listeners.get(type).add(cb);

    return () => {
      this.off(type, cb);
    };
  }

  off(type: string, cb: (event: Event) => MaybePromise<void>) {
    this.listeners.get(type)?.delete(cb);
  }

  async dispatch(event: AppEvent) {
    if (this.eventMutexes.get(event.type).isLocked) {
      console.warn(`${event.type} delayed due to an event of the same type already running`);
    }
    await this.eventMutexes.get(event.type).acquire();

    event.before?.();
    try {
      const listeners = this.listeners.get(event.type);
      for (const l of listeners ?? []) {
        await l(event);
      }
      event.after?.();
    } catch (e) {
      event.onError?.(e);
    } finally {
      this.eventMutexes.get(event.type).release();
    }
  }
}

export default App;

