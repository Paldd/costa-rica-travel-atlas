import { resolveRecordId } from "./catalog.js";

const storageKey = "cr-atlas-trips-v1";
const emptyDay = () => ({ note: "", entries: [] });

function read() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    if (!Array.isArray(data?.trips)) return null;
    const trips = data.trips.filter(trip => typeof trip?.id === "string" && typeof trip.name === "string"
      && typeof trip.startDate === "string" && trip.days?.length > 0 && Array.isArray(trip.days)
      && trip.days.every(day => typeof day?.note === "string" && Array.isArray(day.entries)
        && day.entries.every(entry => typeof entry?.key === "string" && typeof entry.recordId === "string")));
    return { trips, activeId: trips.some(trip => trip.id === data.activeId) ? data.activeId : trips[0]?.id || "" };
  } catch {
    return null;
  }
}

export function initialTripPlans() {
  return read() ?? { trips: [], activeId: "" };
}

export function resolveTripRoutes(state, aliases = {}) {
  if (!Object.keys(aliases).length) return state;
  return {
    ...state,
    trips: state.trips.map(trip => ({
      ...trip,
      sourceId: resolveRecordId(trip.sourceId, aliases),
      days: trip.days.map(day => ({
        ...day,
        entries: day.entries.map(stop => ({ ...stop, recordId: resolveRecordId(stop.recordId, aliases) })),
      })),
    })),
  };
}

export function saveTripPlans(fallback, change, useDisk) {
  const next = change(useDisk ? read() ?? fallback : fallback);
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
    return { plans: next, stored: true };
  } catch {
    return { plans: next, stored: false };
  }
}

function entry(recordId) {
  return { key: crypto.randomUUID(), recordId, visited: false };
}

export function newTrip(record) {
  const stages = record?.stages ?? [];
  return {
    id: crypto.randomUUID(),
    name: record?.title || "Новая поездка",
    startDate: record?.startDate || "",
    sourceId: record?.id || "",
    days: stages.length ? stages.map(stage => ({
      note: [stage.title, stage.note].filter(Boolean).join("\n"),
      entries: stage.stops.map(entry),
    })) : [emptyDay()],
  };
}

// A leg belongs to a particular ordered day. Days without a drive do not
// consume an entry in a multi-leg route, so never infer a leg from its index.
export function tripNavigation(trip, records, lines) {
  const template = records.get(trip.sourceId);
  const stages = template?.stages ?? [];
  const route = template?.dossier;
  const points = new Map(route?.stops.map(stop => [stop.point, stop]));
  const routes = [];
  const cardRoutes = [];
  const days = trip.days.map((day, i) => {
    const stage = stages[i];
    const prefix = `День ${i + 1}`;
    const original = stage?.stops.length === day.entries.length
      && day.entries.every(({ recordId }, pos) => recordId === stage.stops[pos]);
    const cards = day.entries.map(({ recordId }) => records.get(recordId)).filter(row => row?.dossier?.stops.length);
    const useStage = original && stage.points?.length;
    const stops = useStage ? stage.points.map(id => points.get(id)).filter(Boolean)
      : [...new Map(cards.flatMap(row => row.dossier.stops.map(stop => [stop.point, stop]))).values()];
    const ids = useStage && stage.segments;
    const line = ids?.length > 1 ? { ...lines[route.line], stages: ids, note: lines[ids[0]].note }
      : ids?.length ? lines[ids[0]] : undefined;
    const title = useStage ? `${prefix} · ${stage.title}` : prefix;
    const notices = [useStage && route.accessNotice, ...cards.map(row => row.dossier.accessNotice)];
    const accessNote = [...new Set(notices.filter(Boolean).map(notice => notice.title))].join(" · ");
    if (useStage) routes.push({ title, prefix, stops, line, accessNote });
    for (const card of cards) {
      const detail = card.dossier;
      const entry = { prefix, title: card.title, stops: detail.stops, line: lines[detail.line], accessNote: detail.accessNotice?.title };
      cardRoutes.push(entry);
      routes.push(entry);
    }
    return { title, stops, line, accessNote, original, edited: Boolean(stage && !original) };
  });
  // Preserve the full template geometry for unedited plans, including trips
  // that have a single continuous route with no per-day segment breakdown.
  if (route?.stops.length && stages.length === days.length && days.every(day => day.original)) {
    return { days, intact: true, routes: [
      { title: template.title, prefix: "Основа поездки", stops: route.stops, line: lines[route.line], accessNote: route.accessNotice?.title },
      ...cardRoutes,
    ] };
  }
  return { days, routes, intact: false };
}

export function selectNewTrip(state, trip) {
  return { activeId: trip.id, trips: [...state.trips, trip] };
}

export function editTrip(state, id, change) {
  return { ...state, trips: state.trips.map(trip => trip.id === id ? change(trip) : trip) };
}

export function addRouteToTrip(state, recordId) {
  const active = state.trips.find(trip => trip.id === state.activeId);
  const plan = active ? state : selectNewTrip(state, newTrip());
  return editTrip(plan, plan.activeId, trip => {
    if (trip.days.some(day => day.entries.some(stop => stop.recordId === recordId))) return trip;
    const [first, ...rest] = trip.days;
    return { ...trip, days: [{ ...first, entries: [...first.entries, entry(recordId)] }, ...rest] };
  });
}

export function appendTripDay(trip) {
  return { ...trip, days: [...trip.days, emptyDay()] };
}

export function dateForDay(startDate, index) {
  if (!startDate) return "";
  const date = new Date(startDate + "T00:00:00Z");
  if (Number.isNaN(date.valueOf())) return "";
  date.setUTCDate(date.getUTCDate() + index);
  return new Intl.DateTimeFormat("ru-RU", {
    weekday: "short", day: "numeric", month: "long", timeZone: "UTC",
  }).format(date);
}
