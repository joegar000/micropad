import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../model/app';
import { Button, HoldDragFeedback } from "micropad-ui";
import { clamp } from 'es-toolkit/math';

interface Coordinates {
  x: number;
  y: number;
}

const HOLD_DELAY_MS = 500; // How long to hold before dragging starts
const MOVE_TOLERANCE_PX = 5; // Cancel hold if finger/cursor drifts before timer fires

export function IsEditingToggle() {
  const app = useApp();
  const [position, setPosition] = useState<Coordinates>({ x: 100, y: 100 });
  const [isDragging, setIsDragging] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const dragElementRef = useRef<HTMLDivElement>(null);

  const dragState = useRef<{
    isPressing: boolean;
    isDragging: boolean;
    pointerId: number | null;
    timerId: number | null;
    startX: number;
    startY: number;
    deltaX: number;
    deltaY: number;
  }>({
    isPressing: false,
    isDragging: false,
    pointerId: null,
    timerId: null,
    startX: 0,
    startY: 0,
    deltaX: 0,
    deltaY: 0,
  });

  useEffect(() => {
    const observer = new ResizeObserver(() => {
      setPosition((p) => ({
        x: clamp(p.x, 0, window.innerWidth - (ref.current?.querySelector('button')?.clientWidth ?? 0)),
        y: clamp(p.y, 0, window.innerHeight - (ref.current?.querySelector('button')?.clientHeight ?? 0))
      }));
    });
    observer.observe(document.documentElement);
    return () => {
      observer.unobserve(document.documentElement);
    };
  }, [setPosition]);

  function clearHoldTimer() {
    if (dragState.current.timerId !== null) {
      window.clearTimeout(dragState.current.timerId);
      dragState.current.timerId = null;
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;

    const target = e.currentTarget;
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;

    clearHoldTimer();

    dragState.current = {
      isPressing: true,
      isDragging: false,
      pointerId,
      startX,
      startY,
      deltaX: 0,
      deltaY: 0,
      timerId: window.setTimeout(() => {
        // Threshold reached: transition from button press to drag mode
        dragState.current.isDragging = true;
        dragState.current.timerId = null;
        setIsDragging(true);

        if (target.isConnected) {
          target.setPointerCapture(pointerId);
        }
      }, HOLD_DELAY_MS),
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragState.current.isPressing) return;

    const deltaX = e.clientX - dragState.current.startX;
    const deltaY = e.clientY - dragState.current.startY;

    // Before hold threshold completes: cancel timer if user moves beyond tolerance
    if (!dragState.current.isDragging) {
      if (Math.hypot(deltaX, deltaY) > MOVE_TOLERANCE_PX) {
        clearHoldTimer();
        dragState.current.isPressing = false;
      }
      return;
    }

    // Active drag mode
    dragState.current.deltaX = deltaX;
    dragState.current.deltaY = deltaY;

    if (dragElementRef.current) {
      dragElementRef.current.style.top = `${position.y + deltaY}px`;
      dragElementRef.current.style.left = `${position.x + deltaX}px`;
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    clearHoldTimer();

    const wasDragging = dragState.current.isDragging;
    const wasPressing = dragState.current.isPressing;
    const { deltaX, deltaY } = dragState.current;

    dragState.current.isPressing = false;
    dragState.current.isDragging = false;
    dragState.current.pointerId = null;

    if (wasDragging) {
      setIsDragging(false);

      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      setPosition((prev) => ({
        x: clamp(prev.x + deltaX, 0, window.innerWidth - (ref.current?.querySelector('button')?.clientWidth ?? 0)),
        y: clamp(prev.y + deltaY, 0, window.innerHeight - (ref.current?.querySelector('button')?. clientHeight ?? 0))
      }));
    } else if (wasPressing && e.type === 'pointerup') {
      app.isEditing = !app.isEditing;
    }
  }

  return (
    <div
      ref={ref}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onContextMenu={(e) => e.preventDefault()} // Prevents long-press context menu on touch
    >
      <HoldDragFeedback
        ref={dragElementRef}
        holdMs={HOLD_DELAY_MS}
        isDragging={isDragging}
        style={{
          position: 'fixed',
          top: position.y,
          left: position.x,
          zIndex: 50,
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        <Button
          type="button"
          className="aspect-square rounded-full transition-none"
          style={{ cursor: isDragging ? 'grabbing' : 'pointer' }}
        >
          {app.isEditing ? 'Lock' : 'Edit'}
        </Button>
      </HoldDragFeedback>
    </div>
  );
}

