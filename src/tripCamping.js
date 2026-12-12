import { encodeCsv } from "./csv.js";
import { pitchRows } from "./pitchTable.js";
import { weekendCriteria } from "./weekend.js";

// Outing links run from a particular camp gate to a particular activity pin.
// Do not reverse these times or infer a connection from the region or a straight line.
export function campApproaches(trip, byId) {
  if (!trip.stages?.length || trip.dossier?.accessNotice || !trip.access.some(mode => ["car", "4x4"].includes(mode))) return [];
  const visits = new Map();
  for (const stage of trip.stages) {
    for (const id of stage.stops) {
      if (!visits.has(id)) visits.set(id, []);
      visits.get(id).push(stage.day);
    }
  }
  const options = [];
  for (const camp of byId.values()) {
    if (!camp.outings?.length || !camp.campsite || camp.dossier.accessNotice) continue;
    const start = camp.dossier.stops.find(p => p.point === camp.drive?.lindora?.point);
    if (!start) continue;
    for (const link of camp.outings) {
      const days = visits.get(link.id);
      const place = byId.get(link.id);
      if (!days || !place || place.dossier.accessNotice || link.minutes > 60) continue;
      const end = place.dossier.stops.find(p => p.point === link.point);
      if (end) options.push({ days, camp, start, place, link, end });
    }
  }
  return options;
}

export function tripPitchRows(options, query, sources) {
  const criteria = weekendCriteria(query);
  const day = Number(query.get("campDay"));
  const max = Number(query.get("campMinutes")) || 60;
  const rows = [];
  for (const option of options) {
    if ((day && !option.days.includes(day)) || option.link.minutes > max) continue;
    for (const row of pitchRows([option.camp], criteria, sources)) {
      rows.push({ ...row, ...option });
    }
  }
  return rows.sort((a, b) => (day ? 0 : a.days[0] - b.days[0]) || a.link.minutes - b.link.minutes || a.link.meters - b.link.meters);
}

export function campDirections(start, end) {
  const params = new URLSearchParams({ api: "1", origin: start.coords.join(","),
    destination: end.coords.join(","), travelmode: "driving" });
  return "https://www.google.com/maps/dir/?" + params;
}

export function tripCampCsv(trip, rows, sources, baseUrl) {
  const family = rows.some(row => row.familyOnly || row.ageInput?.trim());
  const placeUrl = id => new URL("#place/" + id, baseUrl).href;
  return encodeCsv(["Поездка", "Дни с этим местом", "Кемпинг", "Площадка", "Точка выезда", "Место", "Конечный ориентир",
    "Минут от лагеря без пробок", "Км от лагеря", "Дорога", "Палатка", "Подъезд", "Костёр", "Приватность", "Удобства",
    "Тариф", "Ориентир за проживание", "Условия тарифа", "Примечание", "Контакты", "Кемпинг в атласе", "Место в атласе",
    "Источники площадки", "Проверка площадки", "Расчёт дороги", "Дата расчёта", "Поездка в атласе",
    ...(family ? ["Возраст детей", "Цена по возрасту", "Источник детского тарифа", "Тариф сверен"] : [])],
  rows.map(r => [trip.title, r.days.join(", "), r.camp.title, r.pitch.name, r.start.name, r.place.title, r.end.name,
    r.link.minutes, (r.link.meters / 1000).toFixed(1), campDirections(r.start, r.end), r.sleep, r.access, r.fire, r.privacy, r.amenities,
    r.price, r.estimate, r.pitch.price?.note, r.pitch.notes,
    r.contacts.map(c => [c.name, c.phone, c.whatsapp, c.email, c.url].filter(Boolean).join(" · ")).join(" | "),
    placeUrl(r.camp.id), placeUrl(r.place.id), r.refs.map(s => s.url).join(" | "), r.pitch.checked,
    sources[r.link.source].url, r.link.checked, placeUrl(trip.id),
    ...(family ? [r.ageInput, r.ageRate, r.ageSource?.url, r.pitch.price?.family?.checked] : [])]));
}
