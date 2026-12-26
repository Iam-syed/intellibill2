"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type ActionMenuItem = {
  label: string;
  onSelect: () => void;
  destructive?: boolean;
  positive?: boolean;
  disabled?: boolean;
};

type ActionMenuProps = {
  label: string;
  items: ActionMenuItem[];
  disabled?: boolean;
};

type MenuPosition = {
  top: number;
  left: number;
  maxHeight: number;
};

const MENU_WIDTH = 168;
const MENU_MAX_HEIGHT = 260;
const VIEWPORT_GAP = 8;

export function ActionMenu({ label, items, disabled = false }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!open) return;

    let frame = 0;

    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;

      const rect = trigger.getBoundingClientRect();
      const estimatedHeight = Math.min(
        MENU_MAX_HEIGHT,
        Math.max(44, items.length * 38 + 10),
      );
      const roomBelow = window.innerHeight - rect.bottom - VIEWPORT_GAP;
      const roomAbove = rect.top - VIEWPORT_GAP;
      const openAbove = roomBelow < estimatedHeight && roomAbove > roomBelow;
      const maxHeight = Math.max(
        100,
        Math.min(MENU_MAX_HEIGHT, openAbove ? roomAbove : roomBelow),
      );
      const actualHeight = Math.min(estimatedHeight, maxHeight);
      const left = Math.max(
        VIEWPORT_GAP,
        Math.min(
          rect.right - MENU_WIDTH,
          window.innerWidth - MENU_WIDTH - VIEWPORT_GAP,
        ),
      );

      const nextPosition = {
        top: openAbove
          ? Math.max(VIEWPORT_GAP, rect.top - actualHeight - 6)
          : rect.bottom + 6,
        left,
        maxHeight,
      };

      setPosition((current) => {
        if (
          current &&
          current.top === nextPosition.top &&
          current.left === nextPosition.left &&
          current.maxHeight === nextPosition.maxHeight
        ) {
          return current;
        }
        return nextPosition;
      });
    };

    const schedulePositionUpdate = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        updatePosition();
      });
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    updatePosition();
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", schedulePositionUpdate);
    window.addEventListener("scroll", schedulePositionUpdate, true);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", schedulePositionUpdate);
      window.removeEventListener("scroll", schedulePositionUpdate, true);
    };
  }, [open, items.length]);

  useEffect(() => {
    if (!open) setPosition(null);
  }, [open]);

  return (
    <div className="ib-action-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="ib-action-menu-trigger"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        <span aria-hidden="true">⋮</span>
      </button>

      {open && position && typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            className="ib-action-menu-content"
            role="menu"
            style={{
              position: "fixed",
              top: position.top,
              left: position.left,
              right: "auto",
              bottom: "auto",
              width: MENU_WIDTH,
              maxHeight: position.maxHeight,
              overflowY: "auto",
              zIndex: 10000,
            }}
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className={`ib-action-menu-item${item.destructive ? " is-destructive" : item.positive ? " is-positive" : ""}`}
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
