import type React from "react";
import type { IPreservedState, IRuntimeState } from "../shared";
import type { NamespacedClientSignal } from "./signal";

export interface IClientPluginContext {
  runtimeState: IRuntimeState;
  preservedState: IPreservedState;
  signal: NamespacedClientSignal;
}

export interface Widget {
  readonly displayName: string;
  readonly Component: React.FC<{}>;
}

export abstract class ClientPlugin {
  readonly context: IClientPluginContext;
  abstract readonly displayName: string;
  protected abstract readonly widgets: { [id: string]: Widget };

  constructor(context: IClientPluginContext) {
    this.context = context;
  }

  get widgetIds(): string[] {
    return Object.keys(this.widgets);
  }

  getWidget(widgetId: string): Widget {
    return this.widgets[widgetId];
  }
}
