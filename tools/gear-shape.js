// Where the outside of a piece is, worked out once when its model is made. `points` holds x, y, z in meters.
export function shape(points, centre) {
  let radius = 0;
  for (let i = 0; i < points.length; i += 3) {
    radius = Math.max(radius, Math.hypot(points[i] - centre[0], points[i + 1] - centre[1], points[i + 2] - centre[2]));
  }
  // The outermost points in many directions stand in for the whole shape when finding the floor.
  const feet = [];
  for (let k = 0; k < 160; k += 1) {
    const y = 1 - (2 * (k + 0.5)) / 160;
    const a = k * 2.399963;
    const way = [Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)];
    let far = -Infinity;
    let best = 0;
    for (let i = 0; i < points.length; i += 3) {
      const d = points[i] * way[0] + points[i + 1] * way[1] + points[i + 2] * way[2];
      if (d > far) { far = d; best = i; }
    }
    feet.push(...[0, 1, 2].map((j) => +(points[best + j] - centre[j]).toFixed(7)));
  }
  return { centre: centre.map((v) => +v.toFixed(7)), radius: +radius.toFixed(7), feet };
}
