import React, { useState } from "react";
import { ArrowUpRight, CarFront, ChevronDown, CalendarPlus } from "lucide-react";
import { activities, audiences, chosenActivities, difficulty } from "./catalog.js";
import { checkedOn, dayActivities, departurePoints, driveDuration, matchingOutings, matchingPitches,
  bikeAccessLabels, rideLabels, outingCriteria, pitchFire, pitchEstimate, pitchPrice, pitchSleepLabel, scheduleLabel, scheduleStatus, weekendCriteria } from "./weekend.js";

export function OutingFilters({ query, change, local = false }) {
  return <fieldset className="outing-filters">
    <legend>{local ? "Подобрать маршрут" : "На следующий день из лагеря"}</legend>
    <div>
      <label>Занятие<select aria-label="Занятие" value={query.get("outing") || ""} onChange={event => change("outing", event.target.value)}>
        <option value="">{local ? "Все варианты" : "Любое"}</option>
        {Object.entries(dayActivities).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>На машине от лагеря<select aria-label="На машине от лагеря" value={query.get("outingMax") || ""} onChange={event => change("outingMax", event.target.value)}>
        <option value="">{local ? "До 1 часа" : "Время не задано"}</option>
        {[15, 30, 45, 60].map(value => <option key={value} value={value}>До {value} мин</option>)}
      </select></label>
      {["ebike", "emtb"].includes(query.get("outing")) &&
        <label className="outing-bike">Условия поездки<select aria-label="Условия поездки на e-bike" value={query.get("outingBike") || ""}
          onChange={event => change("outingBike", event.target.value)}>
          <option value="">Все варианты</option>
          {Object.entries(rideLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>}
      <label>Маршрут от, км<input type="number" min="0" step="any" placeholder="От" inputMode="decimal"
        value={query.get("outingMinKm") || ""} onChange={event => change("outingMinKm", event.target.value)} /></label>
      <label>Маршрут до, км<input type="number" min="0" step="any" placeholder="До" inputMode="decimal"
        value={query.get("outingMaxKm") || ""} onChange={event => change("outingMaxKm", event.target.value)} /></label>
    </div>
    {!local && <p className="weekend-hint">Ищем занятия в пределах часа по дорогам. Километры относятся к самому маршруту. Если задать дату заезда, проверим график занятия на следующий день.</p>}
  </fieldset>;
}

const kmLabel = value => value.toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + " км";
function roadLabel(link) {
  return `${driveDuration(link.minutes)} · ${kmLabel(link.meters / 1000)}`;
}

function directions(start, end) {
  const params = new URLSearchParams({ api: "1", origin: start.coords.join(","),
    destination: end.coords.join(","), travelmode: "driving" });
  return "https://www.google.com/maps/dir/?" + params;
}

export function NearbyLodging({ camp, links, byId, linkTo, sources }) {
  const [expanded, setExpanded] = useState(false);
  const start = camp.dossier.stops.find(stop => stop.point === camp.drive?.lindora?.point);
  if (!links.length || !start) return null;
  const shown = expanded ? links : links.slice(0, 2);
  return <section className="camp-trips lodging-options">
    <h2>Если понадобится номер · {links.length}</h2>
    <p>Дорога от лагеря в одну сторону, без пробок. В дождь заложите запас. Позвоните заранее и уточните свободные номера, возраст детей и поздний заезд.</p>
    <ul>{shown.map(link => {
      const place = byId.get(link.id);
      const end = place.dossier.stops.find(stop => stop.point === link.point);
      const contact = place.dossier.contacts[0];
      const children = place.audience.filter(id => ["family-small", "family-mid", "family-teen"].includes(id));
      return <li key={link.id}>
        <strong>≈ {roadLabel(link)}</strong>
        <a href={linkTo(link.id)}>{place.title}</a>
        <span>{children.length ? children.map(id => audiences[id]).join(" · ") : "В подборке для взрослых"}</span>
        <p>{place.conditions}</p>
        <div className="lodging-actions">
          {contact.whatsapp && <a href={contact.whatsapp} target="_blank" rel="noreferrer">WhatsApp</a>}
          {contact.phone && <a href={"tel:" + contact.phone.replace(/[^+0-9]/g, "")}>{contact.phone}</a>}
          {contact.url && <a href={contact.url} target="_blank" rel="noreferrer">Контакты и условия</a>}
          <a href={directions(start, end)} target="_blank" rel="noreferrer">Дорога от лагеря ↗</a>
        </div>
        <small>До точки «{end.name}» · <a href={sources[link.source].url} target="_blank" rel="noreferrer">Расчёт {checkedOn(link.checked)}</a></small>
      </li>;
    })}</ul>
    {links.length > 2 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {expanded ? "Свернуть список" : "Другие варианты · " + (links.length - 2)}
    </button>}
  </section>;
}

function activityInfo(place, choice) {
  const activity = choice || place.activities.find(id => Object.hasOwn(dayActivities, id));
  return [dayActivities[activity] || activities[activity], bikeAccessLabels[place.bikeAccess?.kind], Number.isFinite(place.distance) ? kmLabel(place.distance) : "",
    place.dossier.profile?.gain ? "↑ " + place.dossier.profile.gain + " м" : "", difficulty[place.level]].filter(Boolean).join(" · ");
}

export function CampOutings({ camp, byId, query, sources, linkTo, create }) {
  const [filters, setFilters] = useState(() => new URLSearchParams(query));
  const [pitchName, setPitchName] = useState("");
  const [more, setMore] = useState(false);
  const criteria = outingCriteria(filters);
  const weekend = weekendCriteria(query);
  const wantsRoof = query.get("sleep") === "roof" || chosenActivities(query).includes("rooftent");
  const pitches = matchingPitches(camp, wantsRoof && !weekend.sleep
    ? { ...weekend, strictCamp: true, sleep: "roof" } : weekend);
  const pitch = pitches.find(item => item.name === pitchName) || pitches[0];
  const start = camp.dossier.stops.find(s => s.point === camp.drive.lindora.point);
  const matches = matchingOutings(camp, byId, criteria);
  const source = sources[camp.outings[0].source];
  const arrival = weekend.date?.toISOString().slice(0, 10) || "";
  const canPlan = pitch && scheduleStatus(camp, arrival) !== "closed";
  function change(key, value) {
    const next = new URLSearchParams(filters);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "outing") next.delete("outingBike");
    setFilters(next);
    setMore(false);
  }

  function plan(place, link, end) {
    const origin = camp.drive[weekend.origin];
    const dayOne = [
      origin && departurePoints[weekend.origin] + " → лагерь ≈ " + driveDuration(origin.minutes) + ".",
      [pitch.name, pitchSleepLabel(pitch), pitchFire[pitch.fire], pitchPrice(pitch.price)].filter(Boolean).join(" · "),
      pitchEstimate(pitch, weekend.guests, 1), pitch.price?.note, pitch.notes, scheduleLabel(camp, arrival),
    ];
    const dayTwo = [
      "На машине ≈ " + roadLabel(link) + " в одну сторону.",
      start.name + " → " + end.name + ".", end.note, activityInfo(place, criteria.activity), place.bikeAccess?.notes,
      scheduleLabel(place, criteria.date), "Сверьте с хозяевами время выезда из лагеря и парковку у старта.",
    ];
    create({
      title: camp.title + " → " + place.title,
      startDate: arrival,
      stages: [
        { title: "Заезд и ночёвка", stops: [camp.id], note: dayOne.filter(Boolean).join("\n") },
        { title: "Из лагеря на маршрут", stops: [place.id], note: dayTwo.filter(Boolean).join("\n") },
      ],
    });
  }

  return <section className="camp-outings" aria-label="Из лагеря на маршрут">
    <h2>Из лагеря на маршрут</h2>
    <p>Выберите занятие {criteria.date ? "на " + checkedOn(criteria.date) : "на второй день"}. Сохраним ночёвку и выезд отдельной поездкой.</p>
    <OutingFilters query={filters} change={change} local />
    {pitches.length > 1 && <label className="outing-pitch">Место на ночь
      <select value={pitch.name} onChange={event => setPitchName(event.target.value)}>
        {pitches.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
      </select>
    </label>}
    {!canPlan && <p>Для ночёвки проверьте дату и условия площадки. Создание плана недоступно.</p>}
    <p className="outing-summary" role="status">{matches.length
      ? "Вариантов по времени в пути · " + matches.length
      : "Подходящих вариантов с расчётом дороги нет. Измените фильтры или поищите по радиусу ниже."}</p>
    <ul className="outing-list">{matches.slice(0, more ? undefined : 3).map(link => {
      const place = byId.get(link.id);
      const end = place.dossier.stops.find(item => item.point === link.point);
      return <li key={place.id}>
        <div className="outing-road">
          <strong><CarFront size={17} aria-hidden="true" /> ≈ {roadLabel(link)}</strong>
          <a href={directions(start, end)} target="_blank" rel="noopener noreferrer">Подъезд <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
        <div className="outing-description">
          <a href={linkTo(place.id)}>{place.title}</a>
          <div>{activityInfo(place, criteria.activity)}</div>
          {criteria.date && <small>{scheduleLabel(place, criteria.date)}</small>}
          <details><summary>Точка приезда и условия</summary>
            <p>{end.name} · {end.note}</p><p>{place.conditions}</p>
          </details>
        </div>
        <button type="button" className="button secondary" disabled={!canPlan}
          onClick={() => plan(place, link, end)}><CalendarPlus size={17} aria-hidden="true" />План на 2 дня</button>
      </li>;
    })}</ul>
    {matches.length > 3 && <button type="button" className="quiet-button outing-more" aria-expanded={more} onClick={() => setMore(!more)}>
      {more ? "Свернуть" : "Ещё " + (matches.length - 3)} <ChevronDown aria-hidden="true" size={16} />
    </button>}
    <p className="outing-note">Отправление от ориентира «{start.name}». Время в одну сторону без пробок и остановок.
      Уточните последние метры, проезд после дождя и доступ на частную территорию.
      {" "}<a href={source.url} target="_blank" rel="noopener noreferrer">OSRM · © OpenStreetMap</a> · {checkedOn(camp.outings[0].checked)}
      {" · "}<a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">Исправить карту</a>
    </p>
  </section>;
}
