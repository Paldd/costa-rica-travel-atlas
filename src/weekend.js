export const driveLimits = { 30: "До 30 минут", 60: "До 1 часа", 120: "До 2 часов", 180: "До 3 часов" };

export const departurePoints = {
  lindora: "Terrazas Lindora",
  sanJose: "Центр Сан-Хосе",
};

export const pitchSleep = {
  tent: "Наземная палатка",
  roof: "Палатка на крыше",
};

export const roofProofLabels = {
  host: "Палатку на крыше указывают хозяева",
  guide: "Палатка на крыше указана в путеводителе",
  vehicle: "Есть въезд, палатку уточнить",
};

// Some listings publish their WhatsApp link as their only contact page.
// Keep the contact tied to this pitch. Nearby guides can also have a number.
export function pitchWhatsApp(pitch, contacts) {
  for (const contact of contacts) {
    if (!pitch.sources.includes(contact.source)) continue;
    const url = contact.whatsapp || contact.url;
    if (/^https:\/\/wa\.me\/[1-9]\d{7,14}$/.test(url)) return { name: contact.name, url };
  }
  return null;
}

export function pitchSleepLabel(pitch) {
  return pitch.sleep.map(id => id === "roof"
    ? roofProofLabels[pitch.roofEvidence?.kind] || "Уточнить палатку на крыше"
    : pitchSleep[id]).join(" · ");
}

export const pitchFire = {
  private: "Личное кострище",
  group: "Костровая зона только для своей группы",
  shared: "Общая костровая зона",
  designated: "Разрешённое кострище · формат уточнить",
  permitted: "Огонь разрешён · место уточнить",
  prohibited: "Костёр запрещён",
  unknown: "Правила костра уточнить",
};

const fireChoices = { ...pitchFire, allowed: "Можно развести костёр" };
const allowsFire = new Set(["private", "group", "shared", "designated", "permitted"]);

export const pitchPrivacy = {
  private: "Отдельная площадка",
  shared: "Общая площадка",
  unknown: "Приватность уточнить",
};

export const pitchAmenities = {
  toilet: "Туалет",
  kitchen: "Кухня",
  electricity: "Электричество",
  shower: "Душ",
  "drinking-water": "Питьевая вода",
  view: "Вид с площадки",
  quiet: "Тихая площадка",
  kids: "Подходит детям",
};

export const pitchAccess = {
  car: "Обычная машина",
  high: "Высокий клиренс",
  "4x4": "Пикап или 4×4",
};

const weekdays = ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"];
const localCalendar = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Costa_Rica" });
const friendlyDate = new Intl.DateTimeFormat("ru-RU", { timeZone: "UTC" });

function calendarDay(value) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = new Date(value + "T00:00:00Z");
  return Number.isNaN(day.valueOf()) || day.toISOString().slice(0, 10) !== value ? null : day;
}

export function checkedOn(value) {
  const day = calendarDay(value);
  return day ? friendlyDate.format(day) : "";
}

export function upcomingFriday(now = new Date()) {
  const day = calendarDay(localCalendar.format(now));
  day.setUTCDate(day.getUTCDate() + (12 - day.getUTCDay()) % 7);
  return day.toISOString().slice(0, 10);
}

function limitValue(params, key) {
  const value = params.get(key);
  if (!value?.trim()) return null;
  const limit = Number(value);
  return Number.isFinite(limit) && limit >= 0 ? limit : null;
}

function option(params, key, labels) {
  const value = params.get(key);
  return Object.hasOwn(labels, value) && value !== "unknown" ? value : "";
}

export const dayActivities = {
  hiking: "Пешие прогулки", trailrun: "Трейлраннинг", ebike: "Электровелосипед",
  emtb: "Горный электровелосипед (e-MTB)", mtb: "MTB", gravel: "Гравийный велосипед", "road-bike": "Шоссе",
  cycling: "Велопрогулки", waterfall: "Водопады", thermal: "Термальные источники",
  kayak: "Каяк", sup: "SUP", rafting: "Рафтинг", boat: "Лодки", catamaran: "Катамараны",
  fishing: "Рыбалка", surf: "Сёрфинг", packraft: "Пакрафт",
};

export function followingDay(date) {
  const day = calendarDay(date);
  if (!day) return "";
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

export const bikeAccessLabels = {
  park: "Парк разрешает e-bike",
  tour: "Тур на e-bike",
  rider: "Трек велосипедиста на e-bike",
  check: "Допуск нужно уточнить",
  event: "Правила велозаезда",
  service: "Прокат, отель или магазин",
  restricted: "На тропах запрещены e-bike",
};
export const rideLabels = Object.fromEntries(["park", "tour", "rider", "check"].map(id => [id, bikeAccessLabels[id]]));

export function outingCriteria(params) {
  const activity = option(params, "outing", dayActivities);
  const limit = limitValue(params, "outingMax");
  const minutes = [15, 30, 45, 60].includes(limit) ? limit : null;
  const from = limitValue(params, "outingMinKm");
  const to = limitValue(params, "outingMaxKm");
  const date = followingDay(params.get("date"));
  return {
    active: Boolean(activity || minutes || from !== null || to !== null),
    activity, minutes, from, to, date,
    bikeMode: ["ebike", "emtb"].includes(activity) ? option(params, "outingBike", rideLabels) : "",
    audience: params.get("audience"), scheduledOnly: Boolean(date && params.get("scheduled") === "1"),
  };
}

// Time, sport, length and opening date have to match a single activity.
export function matchingOutings(camp, byId, criteria) {
  if (!camp.outings || camp.dossier?.accessNotice) return [];
  return camp.outings.filter(link => {
    const place = byId.get(link.id);
    if (!place || place.dossier?.accessNotice || link.minutes > (criteria.minutes || 60)) return false;
    if (place.bikeAccess?.kind === "service" || (criteria.bikeMode && place.bikeAccess?.kind !== criteria.bikeMode)) return false;
    if (criteria.activity === "emtb") {
      if (!place.activities.includes("mtb") || !place.activities.includes("ebike")) return false;
    } else if (criteria.activity && !place.activities.includes(criteria.activity)) return false;
    if (criteria.audience && !place.audience.includes(criteria.audience)) return false;
    if ((criteria.from !== null || criteria.to !== null) && !Number.isFinite(place.distance)) return false;
    if (criteria.from !== null && place.distance < criteria.from) return false;
    if (criteria.to !== null && place.distance > criteria.to) return false;
    const status = scheduleStatus(place, criteria.date);
    return status !== "closed" && (!criteria.scheduledOnly || status === "scheduled");
  });
}

export const lodgingLimits = {
  15: "Номер до 15 мин", 30: "Номер до 30 мин", 45: "Номер до 45 мин",
};

export function matchingLodging(camp, byId, criteria) {
  if (!camp.nearbyLodging || camp.dossier?.accessNotice) return [];
  return camp.nearbyLodging.filter(link => {
    const place = byId.get(link.id);
    if (!place || place.dossier?.accessNotice || link.minutes > (criteria.lodgingMax || 45)) return false;
    if (criteria.outing.audience && !place.audience.includes(criteria.outing.audience)) return false;
    return scheduleStatus(place, criteria.date) !== "closed";
  });
}

export const campTripDays = {
  any: "Есть поездка по дням", two: "Поездка на 2 дня", three: "Поездка на 3 дня",
  four: "Поездка на 4 дня", five: "Поездка на 5 дней", long: "Поездка на 6+ дней",
};

export function matchingCampTrips(camp, byId, criteria) {
  const days = { two: 2, three: 3, four: 4, five: 5 }[criteria.campTrip];
  if (!camp.campTrips || camp.dossier?.accessNotice) return [];
  return camp.campTrips.map(id => byId.get(id)).filter(trip => trip && !trip.dossier?.accessNotice
    && (!days || trip.days === days) && (criteria.campTrip !== "long" || trip.days >= 6)
    && (!criteria.sleep || trip.sleep.includes(criteria.sleep))
    && (!criteria.outing.audience || trip.audience.includes(criteria.outing.audience)))
    .sort((a, b) => a.days - b.days || a.title.localeCompare(b.title, "ru"));
}

export function weekendCriteria(params) {
  const outing = outingCriteria(params);
  const campTrip = option(params, "campTrip", campTripDays);
  const lodgingMax = Number(option(params, "lodgingMax", lodgingLimits)) || null;
  const selected = option(params, "campSleep", pitchSleep);
  const roofProof = selected === "tent" ? "" : option(params, "roofProof", roofProofLabels);
  const sleep = roofProof ? "roof" : selected;
  const fire = params.get("campFire") === "unknown" ? "unknown" : option(params, "campFire", fireChoices);
  const privacy = option(params, "campPrivacy", pitchPrivacy);
  const access = option(params, "campAccess", pitchAccess);
  const amenities = params.getAll("amenity").filter(value => Object.hasOwn(pitchAmenities, value));
  const price = limitValue(params, "campPriceMax");
  const size = limitValue(params, "campGuests");
  const ages = params.get("campAges") || "";
  const familyOnly = params.get("campFamily") === "1";
  const nights = limitValue(params, "campNights") ?? 1;
  const guests = Number.isSafeInteger(size) && size > 0 ? size : null;
  const driveMax = limitValue(params, "driveMax");
  const date = calendarDay(params.get("date"));
  return {
    sleep, roofProof, fire, privacy, access, amenities, price, guests, nights, ages, familyOnly,
    outing, campTrip, lodgingMax,
    strictCamp: Boolean(ages.trim() || familyOnly || lodgingMax || campTrip || outing.active || sleep || fire || privacy || access || amenities.length || price !== null || guests !== null),
    bikeAccess: option(params, "bikeAccess", bikeAccessLabels),
    origin: option(params, "origin", departurePoints) || "lindora",
    driveMax: Object.hasOwn(driveLimits, driveMax) ? driveMax : null,
    kmMin: limitValue(params, "kmMin"),
    kmMax: limitValue(params, "kmMax"),
    gainMin: limitValue(params, "gainMin"),
    gainMax: limitValue(params, "gainMax"),
    date,
    scheduledOnly: Boolean(date && params.get("scheduled") === "1"),
  };
}

export function matchingPitches(record, criteria) {
  const pitches = record.campsite?.pitches || [];
  if (!criteria.strictCamp) return pitches;
  if (record.dossier?.accessNotice?.status === "closed") return [];
  return pitches.filter(pitch => (
    (!criteria.sleep || pitch.sleep?.includes(criteria.sleep))
    // Vehicle access alone is a lead. Include those pitches only on an explicit request.
    && (criteria.sleep !== "roof" || (criteria.roofProof
      ? pitch.roofEvidence?.kind === criteria.roofProof
      : ["host", "guide"].includes(pitch.roofEvidence?.kind)))
    && (!criteria.fire || (criteria.fire === "allowed" ? allowsFire.has(pitch.fire) : pitch.fire === criteria.fire))
    && (!criteria.privacy || pitch.privacy === criteria.privacy)
    // A minimum for a discounted rate is not a booking minimum.
    && (!criteria.guests || !pitch.minGuests || pitch.minGuests <= criteria.guests)
    && (!criteria.familyOnly || (pitch.price?.family && (!criteria.ages.trim() ||
      familyEstimate(pitch, criteria.guests, criteria.nights, criteria.ages).total !== undefined)))
    && (!criteria.access || pitch.access?.includes(criteria.access))
    && criteria.amenities.every(value => pitch.amenities?.includes(value))
    && (criteria.price === null || (pitch.price?.currency === "CRC" && pitch.price.unit
      && Number.isFinite(pitch.price.amount) && pitch.price.amount <= criteria.price))
  ));
}

export function scheduleStatus(record, date) {
  const day = typeof date === "string" ? calendarDay(date) : date;
  if (record.dossier?.accessNotice?.status === "closed") return "closed";
  if (!day || !record.schedule?.weekdays) return "unknown";
  const isoDay = day.toISOString().slice(0, 10);
  const { starts, ends, excludedDates, weekdays: visitDays } = record.schedule;
  if ((starts && isoDay < starts) || (ends && isoDay > ends) || excludedDates?.includes(isoDay)) return "closed";
  const weekday = day.getUTCDay() || 7;
  return visitDays.includes(weekday) ? "scheduled" : "closed";
}

export function scheduleLabel(record, date, now = new Date()) {
  const day = typeof date === "string" ? calendarDay(date) : date;
  const { starts, ends } = record.schedule || {};
  if (starts && starts === ends && calendarDay(starts) && record.dossier?.accessNotice?.status !== "closed") {
    const when = checkedOn(starts);
    if (record.kind === "event") {
      if (ends < localCalendar.format(now)) return `Событие завершилось · ${when}`;
      if (day && scheduleStatus(record, day) === "closed") return `На выбранную дату события нет · ${when}`;
      return `Дата события · ${when}. Условия входа уточните у организатора`;
    }
    if (starts < localCalendar.format(now)) return `Прошедший выезд · ${when}. Новую дату уточните у организатора`;
    if (day && scheduleStatus(record, day) === "closed") return `На выбранную дату выезд не объявлен. Старт · ${when}`;
    return `Старт · ${when} · наличие мест уточните у организатора`;
  }
  if (record.kind === "event" && calendarDay(starts) && calendarDay(ends)
    && record.dossier?.accessNotice?.status !== "closed") {
    const range = `${checkedOn(starts)} – ${checkedOn(ends)}`;
    if (ends < localCalendar.format(now)) return `Событие завершилось · ${range}`;
    if (!day) return `Даты проведения · ${range}. Сверьте часы по дням`;
    if (scheduleStatus(record, day) === "closed") return `На выбранную дату события нет · ${range}`;
  }
  if (!day) return "";
  const label = `${weekdays[day.getUTCDay()]} · ${friendlyDate.format(day)}`;
  switch (scheduleStatus(record, day)) {
    case "closed": return `${label} · закрыто`;
    case "scheduled": return `${label} · по опубликованному графику, наличие мест уточнить`;
    default: return `${label} · график уточнить`;
  }
}

export function matchesWeekend(record, criteria) {
  if (criteria.bikeAccess && record.bikeAccess?.kind !== criteria.bikeAccess) return false;
  const { origin, driveMax, strictCamp, kmMin, kmMax, date } = criteria;
  const minutes = record.drive?.[origin]?.minutes;
  if (driveMax !== null && (!Number.isFinite(minutes) || minutes > driveMax)) return false;
  if (kmMin !== null && (!Number.isFinite(record.distance) || record.distance < kmMin)) return false;
  if (kmMax !== null && (!Number.isFinite(record.distance) || record.distance > kmMax)) return false;
  const gain = record.dossier?.profile?.gain;
  if (criteria.gainMin != null && (!Number.isFinite(gain) || gain < criteria.gainMin)) return false;
  if (criteria.gainMax != null && (!Number.isFinite(gain) || gain > criteria.gainMax)) return false;
  if (date) {
    const status = scheduleStatus(record, date);
    if (status === "closed" || (criteria.scheduledOnly && status !== "scheduled")) return false;
  }
  return !strictCamp || matchingPitches(record, criteria).length > 0;
}

export function driveDuration(minutes) {
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const remainder = rounded % 60;
  return hours ? `${hours} ч${remainder ? ` ${remainder} мин` : ""}` : `${remainder} мин`;
}

const priceUnits = {
  person: "за человека",
  pitch: "за площадку",
  tent: "за палатку",
  "pair-night": "за двоих за ночь",
  night: "за ночь",
  "person-night": "за человека за ночь",
  "adult-night": "за взрослого за ночь",
  "child-night": "за ребёнка за ночь",
  "pitch-night": "за площадку за ночь",
  "group-night": "за группу за ночь",
  "vehicle-night": "за машину за ночь",
  vehicle: "за машину",
};

const rateNames = {
  national: "тариф Nacional", international: "для иностранных гостей", standard: "базовый тариф",
};

function money(amount, currency) {
  const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(amount);
  return number + " " + (currency === "CRC" ? "₡" : currency);
}

// Children count toward the number of guests and any booking minimum, even if free.
export function familyParty(input, guests) {
  if (!input?.trim()) return null;
  const parts = input.trim().split(/\s*[,;]\s*|\s+/);
  if (parts.some(age => !/^(?:[0-9]|1[0-7])$/.test(age))) {
    return { error: "Укажите полные годы от 0 до 17 через пробел или запятую." };
  }
  if (!Number.isSafeInteger(guests) || guests <= parts.length) {
    return { error: "Включите в общее число гостей всех детей и хотя бы одного взрослого." };
  }
  return { ages: parts.map(Number), adults: guests - parts.length };
}

export function familyRateText(price) {
  const rate = price?.family;
  if (!rate) return "";
  const bands = rate.bands.map(([min, max, amount]) =>
    `${min === max ? min : min + "–" + max} ${max === 1 ? "год" : max >= 2 && max <= 4 ? "года" : "лет"} — ${amount ? money(amount, price.currency) : "бесплатно"}`);
  return [rateNames[rate.category], "за ночь", ...bands, "с " + rate.fullFrom + " лет — " + money(rate.adult, price.currency)].join(" · ");
}

export function familyEstimate(pitch, guests, nights, input) {
  const party = familyParty(input, guests);
  if (!party || party.error) return { message: party?.error || "" };
  if (guests < pitch.minGuests) return { message: "Гостей меньше минимума для бронирования." };
  if (!Number.isSafeInteger(nights) || nights < 1) return { message: "Укажите целое число ночей от одной." };
  const price = pitch.price;
  const rate = price?.family;
  if (!rate) return { message: "Уточните у хозяев детский тариф за ночь." };
  // Never extend an explicit bracket to nearby ages omitted by the source.
  const fees = party.ages.map(age => age >= rate.fullFrom ? rate.adult
    : rate.bands.find(([min, max]) => age >= min && age <= max)?.[2]);
  const missing = party.ages.filter((age, i) => fees[i] === undefined);
  if (missing.length) return { message: "Нет цены для возраста " + [...new Set(missing)].join(", ") + " лет. Уточните у хозяев." };
  const total = (party.adults * rate.adult + fees.reduce((sum, amount) => sum + amount, 0)) * nights;
  if (!Number.isSafeInteger(total)) return { message: "Проверьте количество гостей и ночей." };
  const component = n => money(n, price.currency);
  const compact = fees.map(fee => fee ? component(fee) : "бесплатно").join(" + ");
  return { total, currency: price.currency,
    message: [`≈ ${component(total)} за ${guests} чел. × ${nights} ноч.`, rateNames[rate.category],
      `за ночь ${party.adults} × ${component(rate.adult)} + ${compact}`, "без доплат"].join(" · ") };
}

// Only nightly rates with a clear base can be scaled to the full party.
export function pitchEstimate(pitch, guests, nights = 1, ages = "") {
  if (pitch && ages.trim()) return familyEstimate(pitch, guests, nights, ages).message;
  const price = pitch?.price;
  if (!price || !Number.isSafeInteger(guests) || guests < 1 || guests < pitch.minGuests
    || !Number.isSafeInteger(nights) || nights < 1) return "";
  const { unit, currency, amount, followingNight = amount, vehicleFee, pitchFee } = price;
  const pair = unit === "pair-night" && guests === 2;
  if (!pair && unit !== "person-night" && unit !== "adult-night") return "";
  const fees = [];
  let total = (amount + (nights - 1) * followingNight) * (pair ? 1 : guests);
  // Hosts may quote a single stay with a vehicle/plot fee but leave its recurrence unspecified.
  if (vehicleFee || pitchFee) {
    if (nights > 1) fees.push("без доплат за " + [vehicleFee && "машину", pitchFee && "участок"].filter(Boolean).join(" и "));
    else {
      total += (vehicleFee ?? 0) + (pitchFee ?? 0);
      fees.push("включена плата за " + [vehicleFee && "1 машину", pitchFee && "1 участок"].filter(Boolean).join(" и "));
    }
  }
  if (!Number.isFinite(total) || total < 0 || total > Number.MAX_SAFE_INTEGER) return "";
  const rate = unit === "adult-night" ? "все по взрослому тарифу" : "без льгот";
  const sum = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(total);
  return [`≈ ${sum} ${currency === "CRC" ? "₡" : currency} за ${guests} чел. × ${nights} ноч.`, rate, ...(fees.length ? fees : ["базовая цена"])].join(" · ");
}

export function pitchPrice(price) {
  if (!price || !Number.isFinite(price.amount) || !price.currency || !price.unit) return "";
  const amount = new Intl.NumberFormat("ru-RU").format(price.amount);
  return `${amount} ${price.currency === "CRC" ? "₡" : price.currency} ${priceUnits[price.unit] || price.unit}`;
}
