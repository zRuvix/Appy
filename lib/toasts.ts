import { createStore } from "./store";

export type Toast = {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
};

export const toasts = createStore<Toast[]>([]);
let nextId = 1;

export function dismissToast(id: number) {
  toasts.set((list) => list.filter((toast) => toast.id !== id));
}

export function showToast(message: string, action?: Toast["action"]) {
  const id = nextId++;
  toasts.set((list) => [...list.slice(-2), { id, message, action }]);
  setTimeout(() => dismissToast(id), action ? 7000 : 4000);
}
