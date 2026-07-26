export type Axis = "x" | "y" | "z";
export type Vector3 = readonly [number, number, number];
export type Matrix3 = readonly [Vector3, Vector3, Vector3];

export const IDENTITY_ORIENTATION: Matrix3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

const clean = (value: number) => Math.abs(value) < 1e-10 ? 0 : Math.abs(value - Math.round(value)) < 1e-10 ? Math.round(value) : value;

export function matrixMultiply(a: Matrix3, b: Matrix3): Matrix3 {
  return a.map((row) => b[0].map((_, column) => clean(row.reduce(
    (sum, value, index) => sum + value * b[index][column], 0,
  )))) as unknown as Matrix3;
}

export function transformVector(matrix: Matrix3, vector: Vector3): Vector3 {
  return matrix.map((row) => clean(row.reduce(
    (sum, value, index) => sum + value * vector[index], 0,
  ))) as unknown as Vector3;
}

export function rotationMatrix(axis: Axis, degrees: number): Matrix3 {
  const radians = degrees * Math.PI / 180;
  const c = clean(Math.cos(radians));
  const s = clean(Math.sin(radians));
  if (axis === "x") return [[1, 0, 0], [0, c, -s], [0, s, c]];
  if (axis === "y") return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
  return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
}

export function rotateAround(
  point: Vector3,
  centre: Vector3,
  axis: Axis,
  degrees: number,
): Vector3 {
  const relative: Vector3 = [point[0] - centre[0], point[1] - centre[1], point[2] - centre[2]];
  const rotated = transformVector(rotationMatrix(axis, degrees), relative);
  return [clean(rotated[0] + centre[0]), clean(rotated[1] + centre[1]), clean(rotated[2] + centre[2])];
}

export function orientationKey(orientation: Matrix3): string {
  return orientation.flat().map(clean).join(",");
}

export function vectorKey(vector: Vector3): string {
  return vector.map(clean).join(",");
}

