import { type Socket } from 'socket.io-client';
import { useContext, createContext } from 'react';
import { syncedDoc, clientSignalGenerator, type ClientPlugin } from 'micropad-sdk/client';
import { bindMap } from '@joegar000/y-json';
import { mobxify } from '@joegar000/y-json/mobx';
import LayoutModel from './layout.tsx';
import { invariant } from 'es-toolkit/util';
import { action, computed, makeObservable, observable, observableRef } from 'mobx';
import type { Schema } from '../../server/app/db/db.ts';
import { transact, YModel } from './y.tsx';

export default class AppModel extends YModel {
  socket: Socket;
  plugins: ClientPlugin[];
  data: Schema["layouts"];

  @observable
  accessor isEditing = true;

  constructor(params: {
    socket: Socket,
    plugins: ClientPlugin[],
    layouts: Schema["layouts"]
  }) {
    super();
    this.socket = params.socket;
    this.plugins = params.plugins;
    this.data = params.layouts;

    makeObservable(this, {
      data: observableRef,
      plugins: observable,
      addLayout: action,
      deleteLayout: action,
      layoutNames: computed,
      layoutLookup: computed
    });
  }

  get layouts() {
    return this.data.map(d => new LayoutModel({
      socket: this.socket,
      data: d
    }));
  }

  @transact
  addLayout(name: string, defaultColumns: number = 3, defaultRows: number = 3) {
    if (name in this.layoutNames)
      return false;
    this.data.push({
      name,
      pages: [{
        columns: defaultColumns,
        rows: defaultRows,
        widgets: {},
        widgetCoords: {}
      }]
    });
    return true;
  }

  @transact
  deleteLayout(name: string) {
    const index = this.data.findIndex(d => d.name === name);
    if (index !== -1) {
      this.data.splice(index, 1);
    }
  }

  get layoutNames() {
    return this.layouts.map(l => l.data.name);
  }

  get layoutLookup() {
    return this.layouts.reduce((lookup, layout) => {
      return { ...lookup, [layout.data.name]: layout };
    }, {} as Record<string, LayoutModel>);
  }

  static async create(socket: Socket) {
    const pluginIds: string[] = await (await fetch('/plugins')).json();
    const doc = await syncedDoc(socket);
    const db = mobxify(bindMap(doc.getMap('db')));
    const getSignal = clientSignalGenerator(socket);
    const plugins = await Promise.all(pluginIds.map(async id => {
      const pluginModule = await import(`/plugins/${id}`);
      invariant(
        typeof pluginModule.default === "function",
        "Client entrypoint must have a default plugin class export"
      );
      const Plugin = pluginModule.default as new (...p: ConstructorParameters<typeof ClientPlugin>) => ClientPlugin;
      return new Plugin({
        // @ts-ignore
        preservedState: db.pluginState,
        runtimeState: mobxify(bindMap(doc.getMap(id))),
        signal: getSignal(id)
      });
    }));
    console.log({ plugins, layouts: db.layouts })
    return new AppModel({
      socket: socket,
      plugins: plugins,
      // @ts-ignore
      layouts: db.layouts
    });
  }
}

export const AppModelContext = createContext<AppModel | null>(null);

export const useApp = () => {
  const app = useContext(AppModelContext);
  if (!app)
    throw Error('Cannot call `useApp` outside of AppModelContext');
  return app;
}
