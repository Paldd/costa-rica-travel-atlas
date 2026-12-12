import React, { useState } from "react";
import {
  checkedOn, departurePoints, driveDuration, pitchAccess, pitchAmenities, pitchFire,
  pitchPrice, pitchPrivacy, pitchSleepLabel, scheduleLabel,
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
      {pitch.minGuests && <> · от {pitch.minGuests} чел.</>}
      {pitch.sleep?.length > 0 && <> · {pitchSleepLabel(pitch)}</>}
      {pitchFire[pitch.fire] && <> · {pitchFire[pitch.fire]}</>}
      {pitch.price && <> · {pitchPrice(pitch.price)}</>}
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

function HostQuestions({ pitch, query }) {
  const [status, setStatus] = useState("");
  const date = checkedOn(query.get("date"));
  const family = ["family-small", "family-mid", "family-teen"].includes(query.get("audience"));
  const roof = query.get("campSleep") === "roof" || (!query.get("campSleep") && pitch.sleep.includes("roof"));
  const message = [
    `¡Hola! ¿Tienen disponibilidad para acampar${date ? " el " + date.replaceAll(".", "/") : ""}?`,
    roof
      ? "¿Podemos abrir una tienda de techo sobre el carro en una parcela plana con espacio para la escalera?"
      : "¿Hay un lugar plano para armar una tienda de campaña en el suelo? ¿Se puede estacionar al lado?",
    "¿Hay una parcela privada y tranquila con buena vista? ¿Qué tan lejos quedan los baños y las duchas?",
    pitch.fire === "prohibited" ? "Entiendo que no se permiten fogatas. ¿Dónde se puede cocinar?"
      : pitch.fire === "shared" ? "¿En qué horario se puede usar la zona común de fogatas?"
      : "¿Se permite hacer fogata en esas fechas? ¿El fogón está en la misma parcela y es de uso exclusivo? ¿Ofrecen leña?",
    "¿Hace falta un 4x4 después de la lluvia? ¿Me pueden enviar una foto de la parcela y la ubicación exacta de la entrada?",
    family ? "¿Admiten niños y cuánto pagan según la edad?" : "",
    "¿Cuál es el precio total por noche, qué incluye y a qué hora se puede entrar y salir? ¡Gracias!",
  ].filter(Boolean).join("\n");
  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setStatus("Скопировано");
    } catch {
      setStatus("Выделите и скопируйте текст вручную");
    }
  }
  return <details className="host-questions">
    <summary>Вопросы хозяину на испанском</summary>
    <p lang="es">{message}</p>
    <button className="button secondary" type="button" onClick={copyMessage}>Скопировать вопросы</button>
    <span role="status">{status}</span>
  </details>;
}

export function CampPitches({ record, sources, query }) {
  const pitches = record.campsite?.pitches || [];
  if (!pitches.length) return null;
  return <section className="dossier-section record-conditions">
    <h3>Площадки и правила кемпинга</h3>
    <ul className="pitch-list">
      {pitches.map(pitch => <li key={pitch.name}>
        <h4>{pitch.name}</h4>
        <dl className="pitch-details">
          <div><dt>Палатка</dt><dd>{pitchSleepLabel(pitch) || "Уточнить у владельца"}</dd></div>
          {pitch.roofEvidence && <div><dt>Установка на крыше · {checkedOn(pitch.roofEvidence.checked)}</dt>
            <dd><a href={sources[pitch.roofEvidence.source].url} target="_blank" rel="noopener noreferrer">
              {sources[pitch.roofEvidence.source].title}</a></dd></div>}
          <div><dt>Костёр</dt><dd>{pitchFire[pitch.fire] || pitchFire.unknown}</dd></div>
          {pitch.minGuests && <div><dt>Минимум для брони</dt><dd>{pitch.minGuests} чел.</dd></div>}
          <div><dt>Приватность</dt><dd>{pitchPrivacy[pitch.privacy] || pitchPrivacy.unknown}</dd></div>
          <div><dt>Подъезд</dt><dd>{pitch.access?.map(id => pitchAccess[id]).join(" · ") || "Подъезд уточнить"}</dd></div>
          <div><dt>Удобства</dt><dd>{pitch.amenities?.map(id => pitchAmenities[id]).join(" · ") || "Удобства уточнить"}</dd></div>
          <div><dt>Цена</dt><dd>{pitchPrice(pitch.price) || "Тариф уточнить"}</dd></div>
        </dl>
        {pitch.price?.note && <p>{pitch.price.note}</p>}
        {pitch.notes && <p>{pitch.notes}</p>}
        {pitch.checked && <p className="check-date">Сверено {checkedOn(pitch.checked)}</p>}
        <SourceLinks ids={pitch.sources || []} sources={sources} />
        <HostQuestions pitch={pitch} query={query} key={query.toString()} />
      </li>)}
    </ul>
  </section>;
}
