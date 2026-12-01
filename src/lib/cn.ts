import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const MOOD_PALETTES: [string, string, string][] = [
  ["#1e1b4b", "#4338ca", "#f59e0b"],
  ["#132a13", "#2d6a4f", "#f4a261"],
  ["#2b1230", "#7c2d7c", "#fb7185"],
  ["#0f172a", "#0284c7", "#38bdf8"],
  ["#27170e", "#9a3412", "#fbbf24"],
  ["#111827", "#374151", "#a78bfa"],
];

export function pickPalette(seed: number): [string, string, string] {
  const index = Math.abs(seed) % MOOD_PALETTES.length;
  return MOOD_PALETTES[index]!;
}
