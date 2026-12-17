"use client";

import type { ReactNode } from "react";
import { Icon } from "./icons";

export const btnBase =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-[10px] border border-transparent px-4 py-[9px] font-bold transition-colors";
export const btnPrimary = `${btnBase} bg-accent text-white hover:bg-accent-hover disabled:bg-accent-muted disabled:text-accent disabled:cursor-default`;
export const btnSecondary = `${btnBase} border-rule bg-surface text-ink hover:bg-hover`;
export const btnDanger = `${btnBase} bg-danger text-white hover:bg-[#b4433e]`;
export const iconBtn =
  "grid size-9 place-items-center rounded-[9px] text-muted transition-colors hover:bg-hover hover:text-ink";
export const fieldLabel = "text-[13px] font-bold";
export const fieldInput =
  "h-11 w-full rounded-[9px] border border-rule bg-surface px-3 text-ink focus:border-accent";

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-20 grid place-items-center overflow-y-auto bg-[rgba(24,34,28,0.35)] p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-[440px] rounded-[18px] bg-surface p-6 shadow-[0_8px_30px_rgba(24,34,28,0.07)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-bold">{title}</h2>
          <button type="button" className={iconBtn} onClick={onClose} aria-label="关闭">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="status"
      className="fixed bottom-6 right-6 z-40 max-w-[calc(100vw-48px)] rounded-[10px] bg-ink px-[18px] py-3 text-sm text-white shadow-[0_8px_30px_rgba(24,34,28,0.07)]"
    >
      {message}
    </div>
  );
}
