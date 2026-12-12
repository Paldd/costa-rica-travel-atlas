import {
  departurePoints, matchingPitches, pitchAccess, pitchAmenities, pitchFire,
  pitchPrice, pitchPrivacy, pitchSleepLabel, roofProofLabels,
} from "./weekend.js";

// Keep one row per pitch. A place can offer different access and fire rules on different plots.
export function pitchRows(records, criteria, sources) {
  return records.flatMap(record => {
    const drive = record.drive?.[criteria.origin];
    const stops = record.dossier?.stops || [];
    const stop = drive ? stops.find(item => item.point === drive.point) : stops[0];
    const pin = stop?.coords ? "https://www.google.com/maps/search/?api=1&query=" + stop.coords.join(",") : "";
    const contacts = record.dossier?.contacts || [];
    return matchingPitches(record, criteria).map(pitch => ({
      record, pitch, drive, stop, pin, contacts,
      sleep: pitchSleepLabel(pitch),
      roofProof: roofProofLabels[pitch.roofEvidence?.kind],
      roofRef: sources[pitch.roofEvidence?.source],
      fire: pitchFire[pitch.fire],
      privacy: pitchPrivacy[pitch.privacy],
      access: pitch.access.map(id => pitchAccess[id]).join(" · "),
      amenities: pitch.amenities.map(id => pitchAmenities[id]).join(" · "),
      price: pitchPrice(pitch.price),
      refs: pitch.sources.map(id => sources[id]),
    }));
  });
}

function quoteCell(value) {
  const raw = String(value ?? "").replace(/[\r\n\t]+/g, " ");
  const safe = /^\s*[=+\-@]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function pitchCsv(rows, origin, baseUrl) {
  const header = [
    "Место", "Площадка", "Палатка", "Минут без пробок от " + departurePoints[origin],
    "Ориентир", "Что отмечено", "Карта", "Подъезд", "Костёр", "Приватность",
    "Удобства", "Тариф", "Условия тарифа", "Примечание", "Ограничения",
    "Контакты", "Карточка", "Сверено", "Источники",
    "Установка на крыше", "Источник по автопалатке", "Дата проверки автопалатки", "Минимум гостей для брони",
  ];
  const values = rows.map(row => [
    row.record.title, row.pitch.name, row.sleep, row.drive?.minutes,
    row.stop?.name, row.stop?.note, row.pin, row.access, row.fire, row.privacy,
    row.amenities, row.price, row.pitch.price?.note, row.pitch.notes, row.record.conditions,
    row.contacts.map(c => [c.name, c.phone, c.whatsapp, c.email, c.url, c.note].filter(Boolean).join(" · ")).join(" | "),
    new URL("#place/" + row.record.id, baseUrl).href, row.pitch.checked,
    row.refs.map(s => s.url).join(" | "),
    row.roofProof, row.roofRef?.url, row.pitch.roofEvidence?.checked, row.pitch.minGuests,
  ]);
  return "\uFEFF" + [header, ...values].map(cells => cells.map(quoteCell).join(",")).join("\r\n") + "\r\n";
}
