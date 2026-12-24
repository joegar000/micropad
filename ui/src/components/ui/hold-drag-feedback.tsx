import { useEffect, useRef, useState, type ComponentPropsWithRef, type CSSProperties, type PointerEvent } from "react"
import { cn } from "cn"
import "./hold-drag-feedback.css"

type HoldDragFeedbackProps = Pick<ComponentPropsWithRef<"div">, "children" | "className" | "style" | "ref"> & {
  holdMs?: number
  outlineColor?: string
  isDragging?: boolean
}

const MOVE_TOLERANCE_PX = 5
const OUTLINE_WIDTH_PX = 2

type Corner = { x: number; y: number }
type Outline = { width: number; height: number; left: number; top: number; path: string }

function cornerRadius(value: string, width: number, height: number): Corner {
  const [horizontal, vertical = horizontal] = value.split(/\s+/)
  const resolve = (length: string, size: number) =>
    Math.max(0, length.endsWith("%") ? (parseFloat(length) / 100) * size : parseFloat(length) || 0)
  return { x: resolve(horizontal, width), y: resolve(vertical, height) }
}

function outlinePath(width: number, height: number, style: CSSStyleDeclaration) {
  const inset = Math.min(OUTLINE_WIDTH_PX / 2, width / 2, height / 2)
  const right = width - inset
  const bottom = height - inset
  const innerWidth = right - inset
  const innerHeight = bottom - inset
  if (innerWidth <= 0 || innerHeight <= 0) return ""

  const corners = [
    cornerRadius(style.borderTopLeftRadius, width, height),
    cornerRadius(style.borderTopRightRadius, width, height),
    cornerRadius(style.borderBottomRightRadius, width, height),
    cornerRadius(style.borderBottomLeftRadius, width, height),
  ]
  const [tl, tr, br, bl] = corners
  // CSS reduces overlapping corner radii proportionally.
  const fit = Math.min(
    1,
    ...[
      [width, tl.x + tr.x],
      [width, bl.x + br.x],
      [height, tl.y + bl.y],
      [height, tr.y + br.y],
    ].map(([space, total]) => total > 0 ? space / total : 1),
  )
  const [topLeft, topRight, bottomRight, bottomLeft] = corners.map(({ x, y }) => ({
    x: Math.max(0, x * fit - inset),
    y: Math.max(0, y * fit - inset),
  }))
  const arc = ({ x, y }: Corner, endX: number, endY: number) =>
    x && y ? `A ${x} ${y} 0 0 1 ${endX} ${endY}` : `L ${endX} ${endY}`

  return [
    `M ${inset + topLeft.x} ${inset}`,
    `H ${right - topRight.x}`,
    arc(topRight, right, inset + topRight.y),
    `V ${bottom - bottomRight.y}`,
    arc(bottomRight, right - bottomRight.x, bottom),
    `H ${inset + bottomLeft.x}`,
    arc(bottomLeft, inset, bottom - bottomLeft.y),
    `V ${inset + topLeft.y}`,
    arc(topLeft, inset + topLeft.x, inset),
    "Z",
  ].join(" ")
}

function outlinedElement(content: HTMLDivElement): HTMLElement | null {
  let element = content.firstElementChild as HTMLElement | null
  while (element) {
    const style = getComputedStyle(element)
    if (
      [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius]
        .some(radius => parseFloat(radius) > 0)
    ) break
    if (element.children.length !== 1 || !(element.firstElementChild instanceof HTMLElement)) break
    const child = element.firstElementChild
    const bounds = element.getBoundingClientRect()
    const childBounds = child.getBoundingClientRect()
    if (
      Math.abs(bounds.width - childBounds.width) > 1 ||
      Math.abs(bounds.height - childBounds.height) > 1 ||
      Math.abs(bounds.left - childBounds.left) > 1 ||
      Math.abs(bounds.top - childBounds.top) > 1
    ) break
    element = child
  }
  return element
}

function measureOutline(content: HTMLDivElement, shape: HTMLElement): Outline | null {
  const contentRect = content.getBoundingClientRect()
  const shapeRect = shape.getBoundingClientRect()
  const scaleX = contentRect.width / content.offsetWidth
  const scaleY = contentRect.height / content.offsetHeight
  if (!scaleX || !scaleY) return null

  const width = shapeRect.width / scaleX
  const height = shapeRect.height / scaleY
  const path = outlinePath(width, height, getComputedStyle(shape))
  if (!path) return null

  return {
    width,
    height,
    left: (shapeRect.left - contentRect.left) / scaleX,
    top: (shapeRect.top - contentRect.top) / scaleY,
    path,
  }
}

function HoldDragFeedback({
  children,
  className,
  style,
  holdMs = 200,
  outlineColor = "var(--ring)",
  isDragging = false,
  ref,
}: HoldDragFeedbackProps) {
  const [pressed, setPressed] = useState(false)
  const [outline, setOutline] = useState<Outline | null>(null)
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const content = contentRef.current
    if (!content) return

    const shape = outlinedElement(content)
    if (!shape) return

    const observer = new ResizeObserver(() => {
      const next = measureOutline(content, shape)
      if (next) setOutline(previous =>
        previous?.width === next.width && previous.height === next.height &&
        previous.left === next.left && previous.top === next.top && previous.path === next.path
          ? previous : next
      )
    })
    observer.observe(content)
    observer.observe(shape)
    return () => observer.disconnect()
  }, [children])

  useEffect(() => {
    if (!pressed) return

    function handleMove(event: globalThis.PointerEvent) {
      const start = pointer.current
      if (start?.id !== event.pointerId) return
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE_PX) {
        pointer.current = null
        setPressed(false)
      }
    }

    function handleEnd(event: globalThis.PointerEvent) {
      if (pointer.current?.id !== event.pointerId) return
      pointer.current = null
      setPressed(false)
    }

    function handleBlur() {
      pointer.current = null
      setPressed(false)
    }

    window.addEventListener("pointermove", handleMove, true)
    window.addEventListener("pointerup", handleEnd, true)
    window.addEventListener("pointercancel", handleEnd, true)
    window.addEventListener("blur", handleBlur)
    return () => {
      window.removeEventListener("pointermove", handleMove, true)
      window.removeEventListener("pointerup", handleEnd, true)
      window.removeEventListener("pointercancel", handleEnd, true)
      window.removeEventListener("blur", handleBlur)
    }
  }, [pressed])

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.defaultPrevented || isDragging || !event.isPrimary || event.button !== 0 || pointer.current) return

    const content = contentRef.current
    const shape = content && outlinedElement(content)
    if (content && shape) setOutline(measureOutline(content, shape))
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
    setPressed(true)
  }

  return (
    <div
      ref={ref}
      className={cn("hold-drag-feedback", className)}
      style={{
        ...style,
        "--hold-drag-duration": `${holdMs}ms`,
      } as CSSProperties}
      data-pressed={pressed && !isDragging}
      onPointerDownCapture={handlePointerDown}
    >
      <div className="hold-drag-feedback__content" ref={contentRef}>
        {children}
        {outline && (
          <svg
            className="hold-drag-feedback__outline"
            aria-hidden="true"
            viewBox={`0 0 ${outline.width} ${outline.height}`}
            style={{ width: outline.width, height: outline.height, left: outline.left, top: outline.top }}
          >
            <path d={outline.path} pathLength="100" fill="none" strokeWidth={OUTLINE_WIDTH_PX} style={{ stroke: outlineColor }} />
          </svg>
        )}
      </div>
    </div>
  )
}

export { HoldDragFeedback }
