// Keep windows reachable when monitors are unplugged or rearranged (F09 / T09).
function visibleOn(bounds, area, margin = 50) {
  return bounds.x < area.x + area.width - margin && bounds.x + bounds.width > area.x + margin &&
    bounds.y < area.y + area.height - margin && bounds.y + bounds.height > area.y;
}

function fitToDisplays(bounds, displays, primary) {
  if (displays.some((d) => visibleOn(bounds, d.workArea))) return bounds;
  const a = primary.workArea;
  return { x: a.x + 40, y: a.y + 40, width: Math.min(bounds.width, a.width - 80), height: Math.min(bounds.height, a.height - 80) };
}

module.exports = { fitToDisplays, visibleOn };
