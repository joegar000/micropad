// @ts-ignore
import clsx from 'clsx';
import Cell from "./cell.tsx";
import { range } from "es-toolkit/math";
import { observer } from "mobx-react-lite";
import { usePage } from "../../model/page.tsx";
import Widget, { WidgetContent } from "./widget.tsx";
import { useApp } from '../../model/app.tsx';

const Grid = observer(() => {
  const app = useApp();
  const page = usePage();
  const columns = page.data.columns;
  const rows = page.data.rows;

  return (
    <div
      className="flex h-full w-full min-h-0 min-w-0 flex-col items-center justify-center overflow-hidden p-1"
      style={{ containerType: "size" }}
    >
      <div
        className="items-center justify-center grid"
        style={{
          aspectRatio: `${columns} / ${rows}`,
          width: `min(100cqw, ${(columns / rows) * 100}cqh)`,
          gridTemplateColumns: `repeat(${columns}, 1fr)`,
          gridTemplateRows: `repeat(${rows}, 1fr)`
        }}
      >
        {app.isEditing && range(columns).map(x => (
          range(rows).map(y => (
            <Cell key={`${x}${y}`} x={x} y={y} />
          ))
        ))}
        {page.widgets.map(({ widget }) => (
          app.isEditing ? <Widget key={`preview-${widget.uniqId}`} {...widget} />
            : (
              <div className="h-full w-full"
                key={widget.uniqId}
                style={{
                  gridColumn: `${page.layout.widgets[widget.uniqId].coords.x + 1} / span ${page.layout.widgets[widget.uniqId].coords.w}`,
                  gridRow: `${page.layout.widgets[widget.uniqId].coords.y + 1} / span ${page.layout.widgets[widget.uniqId].coords.h}`
                }}
              >
                <WidgetContent {...widget} />
              </div>
            )
        ))}
      </div>
    </div>
  );
});
export default Grid;
