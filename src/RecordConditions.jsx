import React from "react";
import {
  checkedOn, departurePoints, driveDuration, pitchAccess, pitchAmenities, pitchFire,
  pitchPrice, pitchPrivacy, pitchSleep, scheduleLabel,
} from "./weekend.js";

function SourceLinks({ ids, sources }) {
  return <div className="dossier-links">
    {ids.map(id => sources[id]).filter(Boolean).map(source =>
      <a key={source.id} href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>)}
  </div>;
}

export function RoutePlanningNotes({ record, origin, date, pitch }) {
  const drive = record.drive?.[origin];
  const schedule = scheduleLabel(record, date);
  if (!drive && !schedule && !pitch) return null;
  return <ul className="card-planning-notes">
    {drive && <li>≈ {driveDuration(drive.minutes)} · {departurePoints[origin]}</li>}
    {schedule && <li>{schedule}</li>}
    {pitch && <li>
      <strong>{pitch.name}</strong>
      {pitch.sleep?.length > 0 && <> · {pitch.sleep.map(id => pitchSleep[id]).join(" / ")}</>}
      {pitchFire[pitch.fire] && <> · {pitchFire[pitch.fire]}</>}
    </li>}
  </ul>;
}

export function DepartureEstimates({ record, sources, date }) {
  const estimates = Object.entries(record.drive || {}).filter(([origin]) => Object.hasOwn(departurePoints, origin));
  const schedule = scheduleLabel(record, date);
  if (!estimates.length && !schedule) return null;
  return <section className="dossier-section record-conditions">
    <h3>Дорога и дата поездки</h3>
    {schedule && <div>
      <p>{schedule}</p>
      {record.schedule?.notes && <p>{record.schedule.notes}</p>}
      {record.schedule?.checked && <p className="check-date">График сверён {checkedOn(record.schedule.checked)}</p>}
      {record.schedule?.source && <SourceLinks ids={[record.schedule.source]} sources={sources} />}
    </div>}
    {estimates.length > 0 && <>
      <ul className="drive-estimates">
        {estimates.map(([origin, estimate]) => {
          const stop = record.dossier?.stops.find(item => item.point === estimate.point);
          return <li key={origin}>
            <strong>{departurePoints[origin]} · ≈ {driveDuration(estimate.minutes)}</strong>
            {stop && <p>{stop.name}</p>}
            {estimate.checked && <span className="check-date">Расчёт от {checkedOn(estimate.checked)}</span>}
            {estimate.source && <SourceLinks ids={[estimate.source]} sources={sources} />}
          </li>;
        })}
      </ul>
      <p className="weekend-hint">Оценка до указанной точки без пробок, очередей и времени на границе.</p>
      <div className="dossier-links">
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>
        <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">Исправить карту</a>
      </div>
    </>}
  </section>;
}

export function CampPitches({ record, sources }) {
  const pitches = record.campsite?.pitches || [];
  if (!pitches.length) return null;
  return <section className="dossier-section record-conditions">
    <h3>Площадки и правила кемпинга</h3>
    <ul className="pitch-list">
      {pitches.map(pitch => <li key={pitch.name}>
        <h4>{pitch.name}</h4>
        <dl className="pitch-details">
          <div><dt>Палатка</dt><dd>{pitch.sleep?.map(id => pitchSleep[id]).join(" · ") || "Уточнить у владельца"}</dd></div>
          <div><dt>Костёр</dt><dd>{pitchFire[pitch.fire] || pitchFire.unknown}</dd></div>
          <div><dt>Приватность</dt><dd>{pitchPrivacy[pitch.privacy] || pitchPrivacy.unknown}</dd></div>
          <div><dt>Подъезд</dt><dd>{pitch.access?.map(id => pitchAccess[id]).join(" · ") || "Подъезд уточнить"}</dd></div>
          <div><dt>Удобства</dt><dd>{pitch.amenities?.map(id => pitchAmenities[id]).join(" · ") || "Удобства уточнить"}</dd></div>
          <div><dt>Цена</dt><dd>{pitchPrice(pitch.price) || "Тариф уточнить"}</dd></div>
        </dl>
        {pitch.price?.note && <p>{pitch.price.note}</p>}
        {pitch.notes && <p>{pitch.notes}</p>}
        {pitch.checked && <p className="check-date">Сверено {checkedOn(pitch.checked)}</p>}
        <SourceLinks ids={pitch.sources || []} sources={sources} />
      </li>)}
    </ul>
  </section>;
}
