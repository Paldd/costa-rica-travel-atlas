// Use explicit links between itinerary days and route geometry. Never assign a
// driving leg by day index (the itinerary may also contain water or rest days).
export function stageLine(stage, line, lines, singleDay) {
  const ids = stage?.segments;
  if (ids?.length === 1) return lines[ids[0]];
  if (ids?.length) return { ...line, stages: ids, note: lines[ids[0]].note };
  if (singleDay && line?.coords && line.source === "drive-osrm-fossgis") return line;
}

// Keep the first occurrence on a whole trip. Selecting a leg recomputes the
// kilometrage from that leg's start, including on a return journey.
export function roadPlan(line, lines) {
  const legs = (line?.stages ? line.stages.map(id => lines[id]) : [line])
    .filter(leg => leg?.source === "drive-osrm-fossgis" && leg.coords && !leg.water);
  if (!legs.length) return null;
  const unique = new Map();
  for (const leg of legs) {
    for (const item of leg.services || []) {
      if (!unique.has(item.id)) unique.set(item.id, { ...item, leg: legs.length > 1 ? leg.title : "" });
    }
  }
  const items = [...unique.values()];
  const fuel = items.filter(item => item.kind === "fuel").length;
  const markets = items.length - fuel;
  const warning = !items.length ? "Рядом с линией пока нет сверенных АЗС и магазинов. Заправьтесь и возьмите воду до выезда."
    : !fuel ? "Поблизости пока нет сверенной АЗС. Заправьтесь заранее."
      : !markets ? "По пути пока нет сверенного магазина. Возьмите воду заранее." : "";
  return { items, fuel, markets, warning };
}

export const supplyNote = "Расстояние до точки указано по прямой от линии. Проверьте заезд, часы работы и наличие топлива или воды.";
export const serviceLabel = item => item.kind === "fuel" ? "АЗС" : "Магазин";
export const serviceUrl = item => "https://www.google.com/maps/search/?api=1&query=" + item.coords.join(",");
export const osmUrl = item => "https://www.openstreetmap.org/" + item.osm;
export function serviceDistance(item) {
  return [item.leg, "≈ " + String(item.km).replace(".", ",") + " км от начала участка", item.offset + " м от линии по прямой"]
    .filter(Boolean).join(" · ");
}
export function serviceEvidence(item) {
  const date = value => value.split("-").reverse().join(".");
  if (item.kind === "market") return "Филиал сети · сверено " + date(item.checked);
  return [item.code, "Проба " + date(item.visit), item.diesel ? "Regular и дизель" : "Regular"].join(" · ");
}
