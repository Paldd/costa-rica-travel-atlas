import {
  departurePoints, matchingPitches, pitchAccess, pitchAmenities, pitchFire,
  familyRateText, pitchEstimate, pitchPrice, pitchPrivacy, pitchSleepLabel, roofProofLabels,
} from "./weekend.js";

import { encodeCsv } from "./csv.js";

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
      estimate: pitchEstimate(pitch, criteria.guests, criteria.nights, criteria.ages),
      ageRate: familyRateText(pitch.price),
      ageSource: sources[pitch.price?.family?.source],
      ageInput: criteria.ages,
      familyOnly: criteria.familyOnly,
      refs: pitch.sources.map(id => sources[id]),
    }));
  });
}

export function pitchCsv(rows, origin, baseUrl) {
  const header = [
    "Место", "Площадка", "Палатка", "Минут без пробок от " + departurePoints[origin],
    "Ориентир", "Что отмечено", "Карта", "Подъезд", "Костёр", "Приватность",
    "Удобства", "Тариф", "Условия тарифа", "Примечание", "Ограничения",
    "Контакты", "Карточка", "Сверено", "Источники",
    "Установка на крыше", "Источник по автопалатке", "Дата проверки автопалатки", "Минимум гостей для брони", "Ориентир за проживание",
  ];
  const family = rows.some(row => row.familyOnly || row.ageInput?.trim());
  if (family) header.push("Возраст детей", "Цена по возрасту", "Источник детского тарифа", "Тариф сверен");
  const values = rows.map(row => [
    row.record.title, row.pitch.name, row.sleep, row.drive?.minutes,
    row.stop?.name, row.stop?.note, row.pin, row.access, row.fire, row.privacy,
    row.amenities, row.price, row.pitch.price?.note, row.pitch.notes, row.record.conditions,
    row.contacts.map(c => [c.name, c.phone, c.whatsapp, c.email, c.url, c.note].filter(Boolean).join(" · ")).join(" | "),
    new URL("#place/" + row.record.id, baseUrl).href, row.pitch.checked,
    row.refs.map(s => s.url).join(" | "),
    row.roofProof, row.roofRef?.url, row.pitch.roofEvidence?.checked, row.pitch.minGuests, row.estimate,
    ...(family ? [row.ageInput, row.ageRate, row.ageSource?.url, row.pitch.price?.family?.checked] : []),
  ]);
    return encodeCsv(header, values);
}
