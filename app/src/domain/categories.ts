import type { CategoryDef, TxType } from "./types";

// Los colores son tokens (tokens.css) con un paso propio para cada tema.
// La paleta se validó para daltonismo en el orden de COLOR_ORDER.
const OTHER: CategoryDef = { name: "Otros", color: "var(--cat-other)", icon: "dots" };

export const CATEGORIES: Record<TxType, CategoryDef[]> = {
  expense: [
    { name: "Comida", color: "var(--cat-2)", icon: "food" },
    { name: "Transporte", color: "var(--cat-1)", icon: "car" },
    { name: "Hogar", color: "var(--cat-8)", icon: "house" },
    { name: "Servicios", color: "var(--cat-4)", icon: "bolt" },
    { name: "Salud", color: "var(--cat-3)", icon: "heart" },
    { name: "Compras", color: "var(--cat-5)", icon: "bag" },
    { name: "Educación", color: "var(--cat-6)", icon: "book" },
    { name: "Ocio", color: "var(--cat-7)", icon: "ticket" },
    OTHER,
  ],
  income: [
    { name: "Salario", color: "var(--cat-3)", icon: "wallet" },
    { name: "Freelance", color: "var(--cat-1)", icon: "laptop" },
    { name: "Ventas", color: "var(--cat-4)", icon: "tag" },
    { name: "Regalo", color: "var(--cat-5)", icon: "gift" },
    OTHER,
  ],
};

const COLOR_ORDER = ["1", "2", "3", "4", "5", "6", "7", "8", "other"].map((k) => `var(--cat-${k})`);

export const categoriesFor = (type: TxType): CategoryDef[] => CATEGORIES[type];

export function categoryDef(type: TxType, name: string): CategoryDef {
  return CATEGORIES[type].find((c) => c.name === name) ?? { ...OTHER, name };
}

export const categoryColor = (type: TxType, name: string): string => categoryDef(type, name).color;

/** Posición del color en la paleta: los segmentos vecinos de la dona siguen este orden. */
export const colorRank = (color: string): number => COLOR_ORDER.indexOf(color);
