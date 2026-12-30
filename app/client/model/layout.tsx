import { type Socket } from "socket.io-client";
import { type Schema } from "../../server/app/db/db.ts";
import { createContext, useContext } from "react";
import { ClientPlugin } from "micropad-sdk/client";
import { action, computed, makeObservable, observableRef } from "mobx";
import PageModel from "./page.tsx";
import { transact, YModel } from "./y.tsx";

export default class LayoutModel extends YModel {
  socket: Socket;
  data: Schema["layouts"][number];

  constructor(params: { socket: Socket, data: Schema["layouts"][number] }) {
    super();
    this.socket = params.socket;
    this.data = params.data;

    makeObservable(this, {
      data: observableRef,
      layoutNames: computed,
      pages: computed,
      usedIds: computed,
      widgets: computed,
      addPage: action,
      removePage: action
    });
  }

  /**
   * Creates a new widget whose uniqId is not yet used.
   * Responds to mobx changes since it checks if `id in this.usedIds`
   */
  newWidget(plugin: ClientPlugin, widgetId: string) {
    return {
      uniqId: this.createId(),
      pluginId: plugin.displayName,
      widgetId: widgetId,
    };
  }

  private createId(): string {
    const id = `${Math.random()}`.replace("0.", "");
    if (this.usedIds.has(id)) return this.createId();
    return id;
  }

  get layoutNames() {
    return Object.keys(this.data);
  }

  get pages() {
    return this.data.pages.map((p, i) => {
      return new PageModel(p, i, this);
    });
  }

  get usedIds() {
    return Object.keys(this.data).reduce((usedIds) => {
      const ids = this.data.pages.flatMap((page) =>
        Object.keys(page.widgets),
      );
      ids.forEach(id => usedIds.add(id));
      return usedIds;
    }, new Set<string>());
  }

  get widgets() {
    type W = {
      coords: Schema['layouts'][number]['pages'][number]['widgetCoords'][string],
      widget: Schema['layouts'][number]['pages'][number]['widgets'][string],
      pageNum: number
    };
    return this.data.pages.reduce((acc, page, pageNum) => {
      return {
        ...acc,
        ...Object.keys(page.widgets).reduce((acc_, uniqId) => ({
          ...acc_,
          [uniqId]: {
            widget: page.widgets[uniqId],
            coords: page.widgetCoords[uniqId],
            pageNum
          }
        }), {} as Record<string, W>)
      };
    }, {} as Record<string, W>);
  }

  @transact
  addPage(index = Infinity, defaultColumns = 3, defaultRows = 3) {
    this.data.pages.splice(index, 0, {
      columns: defaultColumns,
      rows: defaultRows,
      widgets: {},
      widgetCoords: {}
    });
  }

  @transact
  removePage(index: number) {
    this.data.pages.splice(index, 1);
  }
}

export const LayoutModelContext = createContext<LayoutModel | null>(null);

export const useLayout = () => {
  const layout = useContext(LayoutModelContext);
  if (!layout)
    throw Error('Cannot call `useLayout` outside of AppModelContext');
  return layout;
}
