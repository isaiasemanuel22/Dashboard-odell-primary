/** Geometría del «triángulo seguro» de un submenú. */
export interface Point {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Margen arriba y abajo del submenú. */
const CORNER_TOLERANCE_PX = 10;
/** El vértice se corre hacia atrás para absorber el temblor de la mano. */
const APEX_SLACK_PX = 4;

/** 1 si el submenú está a la derecha del vértice, -1 si está a la izquierda. */
export function submenuSide(apex: Point, submenu: Box): 1 | -1 {
  return (submenu.left + submenu.right) / 2 >= apex.x ? 1 : -1;
}

/** El borde del submenú que mira al menú. */
export function nearEdge(apex: Point, submenu: Box): number {
  return submenuSide(apex, submenu) === 1 ? submenu.left : submenu.right;
}

const cross = (o: Point, a: Point, b: Point): number =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** Si `point` va camino del submenú saliendo desde `apex`. */
export function isInSafeTriangle(
  point: Point,
  apex: Point,
  submenu: Box,
): boolean {
  const x = nearEdge(apex, submenu);
  const a = {
    x: apex.x - submenuSide(apex, submenu) * APEX_SLACK_PX,
    y: apex.y,
  };
  const b = { x, y: submenu.top - CORNER_TOLERANCE_PX };
  const c = { x, y: submenu.bottom + CORNER_TOLERANCE_PX };
  const sides = [cross(a, b, point), cross(b, c, point), cross(c, a, point)];
  return sides.every((s) => s >= 0) || sides.every((s) => s <= 0);
}

export function isInBox(point: Point, box: Box): boolean {
  return (
    point.x >= box.left &&
    point.x <= box.right &&
    point.y >= box.top &&
    point.y <= box.bottom
  );
}
