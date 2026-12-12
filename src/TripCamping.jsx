import React, { useState } from "react";
import { downloadFile } from "./downloads.js";
import { campApproaches, campDirections, tripCampCsv, tripPitchRows } from "./tripCamping.js";
import { FamilyPricing } from "./RecordConditions.jsx";
import { checkedOn, driveDuration, pitchFire, pitchSleep, roofProofLabels } from "./weekend.js";

function initialChoices(query, options, sources) {
  const fields = new URLSearchParams();
  for (const key of ["campGuests", "campNights", "campAges", "campFamily", "campFire", "campSleep", "campMinutes", "campDay"]) {
    if (query.get(key)) fields.set(key, query.get(key));
  }
  if (!Object.hasOwn(pitchSleep, fields.get("campSleep"))) {
    fields.set("campSleep", "roof");
    if (!tripPitchRows(options, fields, sources).length) fields.set("campSleep", "tent");
  }
  return fields;
}

export default function TripCamping({ trip, byId, query, sources, linkTo }) {
  const options = campApproaches(trip, byId);
  const [fields, setFields] = useState(() => initialChoices(query, options, sources));
  const [expanded, setExpanded] = useState(false);
  if (!options.length) return null;
  const days = new Set(options.flatMap(o => o.days));
  const results = tripPitchRows(options, fields, sources);
  const count = new Set(results.map(item => item.camp.id)).size;
  const change = (key, value) => {
    const next = new URLSearchParams(fields);
    if (value) next.set(key, value);
    else next.delete(key);
    setFields(next);
    setExpanded(false);
  };
  const unit = trip.stageUnit === "stage" ? "Этап" : "День";
  const roof = fields.get("campSleep") === "roof";
  const exportRows = () => downloadFile(trip.id + "-camping.csv", "text/csv;charset=utf-8",
    tripCampCsv(trip, results, sources, window.location.origin + window.location.pathname));
  return <details className="camp-trips lodging-options trip-camping" open={query.has("campDay") || query.has("campMinutes")}>
    <summary>Кемпинги по дням · {days.size} из {trip.stages.length}</summary>
    <p>Выберите день, чтобы найти ночлег рядом с остановкой. Время в пути рассчитано от лагеря до указанной точки на машине без пробок. Проверьте доступ, время выезда и свободные места.</p>
    <div className="drive-filters">
      <label>{unit} поездки<select aria-label={unit + " поездки"} value={fields.get("campDay") || ""} onChange={e => change("campDay", e.target.value)}>
        <option value="">Все остановки</option>
        {trip.stages.filter(s => days.has(s.day)).map(s => <option key={s.day} value={s.day}>{s.day} · {s.title}</option>)}
      </select></label>
      <label>Вид палатки в поездке<select aria-label="Вид палатки в поездке" value={fields.get("campSleep")} onChange={e => change("campSleep", e.target.value)}>
        {Object.entries(pitchSleep).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select></label>
      <label>От лагеря до остановки<select aria-label="От лагеря до остановки" value={fields.get("campMinutes") || ""} onChange={e => change("campMinutes", e.target.value)}>
        <option value="">До часа</option>
        {[15, 30, 45].map(n => <option key={n} value={n}>До {n} мин</option>)}
      </select></label>
      <label>Огонь на стоянке<select aria-label="Огонь на стоянке" value={fields.get("campFire") || ""} onChange={e => change("campFire", e.target.value)}>
        <option value="">Любые условия</option>
        <option value="allowed">Разрешён хотя бы в одной зоне</option>
        {Object.entries(pitchFire).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select></label>
      <label>Гостей в лагере<input type="number" inputMode="numeric" min="1" placeholder="Для расчёта цены"
        value={fields.get("campGuests") || ""} onChange={e => change("campGuests", e.target.value)} /></label>
      <label>Ночей на площадке<input type="number" inputMode="numeric" min="1" placeholder="1"
        value={fields.get("campNights") || ""} onChange={e => change("campNights", e.target.value)} /></label>
    </div>
    <FamilyPricing fields={fields} change={change} />
    <p role="status">Кемпингов · {count}. Вариантов подъезда с площадок · {results.length}.</p>
    {roof && <p>Показываем только площадки, где хозяева или путеводитель прямо указывают палатку на крыше.</p>}
    {!results.length ? <p>Такого сочетания в проверенных данных нет. Попробуйте другой день или измените условия.</p> :
      <>
        <button type="button" onClick={exportRows}>Скачать кемпинги по дням · CSV</button>
        <ul>{results.slice(0, expanded ? undefined : 4).map(row => {
          const { camp, pitch, place, link, start, end } = row;
          const proof = roof ? pitch.roofEvidence.source : pitch.sources[0];
          return <li key={[camp.id, pitch.name, place.id].join("/")}>
            <strong>{unit} {row.days.join(", ")} · ≈ {driveDuration(link.minutes)} · {(link.meters / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} км</strong>
            <a href={linkTo(camp.id, fields)}>{camp.title}</a>
            <span>{pitch.name} · {row.access} · {row.fire}</span>
            <p>К остановке <a href={linkTo(place.id, fields)}>{place.title}</a></p>
            <span>{start.name} → {end.name}</span>
            {row.price && <p>{row.price}</p>}
            {row.estimate && <div className="stay-estimate">{row.estimate}</div>}
            {row.ageSource && <small><a href={row.ageSource.url} target="_blank" rel="noreferrer">Детский тариф · {checkedOn(pitch.price.family.checked)}</a> · {row.ageRate}</small>}
            {pitch.price?.note && <small>{pitch.price.note}</small>}
            <div className="lodging-actions">
              <a href={campDirections(start, end)} target="_blank" rel="noreferrer">Дорога от лагеря ↗</a>
              <a href={sources[proof].url} target="_blank" rel="noreferrer">{roof ? roofProofLabels[pitch.roofEvidence.kind] : "Источник по площадке"}</a>
            </div>
            <small>Площадка · {checkedOn(pitch.checked)} · <a href={sources[link.source].url} target="_blank" rel="noreferrer">Дорога · {checkedOn(link.checked)}</a></small>
          </li>;
        })}</ul>
        {results.length > 4 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Свернуть варианты" : "Показать ещё · " + (results.length - 4)}
        </button>}
      </>}
  </details>;
}
