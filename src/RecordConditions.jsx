import React, { useState } from "react";
import {
  bikeAccessLabels, checkedOn, departurePoints, driveDuration, familyParty, familyRateText, pitchAccess, pitchAmenities, pitchFire,
  pitchEstimate, pitchPrice, pitchPrivacy, pitchSleepLabel, pitchWhatsApp, scheduleLabel,
} from "./weekend.js";

function SourceLinks({ ids, sources }) {
  return <div className="dossier-links">
    {ids.map(id => sources[id]).filter(Boolean).map(source =>
      <a key={source.id} href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>)}
  </div>;
}

export function FamilyPricing({ fields, change }) {
  const ages = fields.get("campAges") || "";
  const party = familyParty(ages, Number(fields.get("campGuests")));
  return <div className="family-pricing">
    <label className="weekend-number">Возраст детей, лет
      <input type="text" placeholder="Например, 3, 7" value={ages} maxLength={100}
        onChange={e => change("campAges", e.target.value)} aria-invalid={Boolean(party?.error)} />
    </label>
    <label className="family-filter">
      <input type="checkbox" checked={fields.get("campFamily") === "1"}
        onChange={e => change("campFamily", e.target.checked ? "1" : "")} />
      Только с расчётом для детей
    </label>
    <p aria-live="polite" className="weekend-hint">{party?.error || (party
      ? `Взрослых — ${party.adults}, детей — ${party.ages.length}. Сверьте категорию тарифа, доплаты за машину и место.`
      : "Включите детей в общее число гостей. Введите возраст каждого через запятую. Без возраста считаем всех по полной цене.")}</p>
  </div>;
}

export function RoutePlanningNotes({ record, origin, date, pitch, guests, nights, ages }) {
  const drive = record.drive?.[origin];
  const schedule = scheduleLabel(record, date);
  const estimate = pitchEstimate(pitch, guests, nights, ages);
  if (!drive && !schedule && !pitch && !record.bikeAccess) return null;
  return <ul className="card-planning-notes">
    {drive && <li>≈ {driveDuration(drive.minutes)} · {departurePoints[origin]}</li>}
    {schedule && <li>{schedule}</li>}
    {record.bikeAccess && <li><strong>{bikeAccessLabels[record.bikeAccess.kind]}</strong></li>}
    {pitch && <li>
      <strong>{pitch.name}</strong>
      {pitch.minGuests && <> · от {pitch.minGuests} чел.</>}
      {pitch.sleep?.length > 0 && <> · {pitchSleepLabel(pitch)}</>}
      {pitchFire[pitch.fire] && <> · {pitchFire[pitch.fire]}</>}
      {pitch.price && <> · {pitchPrice(pitch.price)}</>}
      {estimate && <div className="stay-estimate">{estimate}</div>}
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

function HostQuestions({ pitch, query, contacts }) {
  const [status, setStatus] = useState("");
  const [arrival, setArrival] = useState(query.get("date") || "");
  const [guests, setGuests] = useState(query.get("campGuests") || "");
  const [nights, setNights] = useState(query.get("campNights") || "");
  const [ages, setAges] = useState(query.get("campAges") || "");
  const [family, setFamily] = useState(Boolean(ages.trim()) || ["family-small", "family-mid", "family-teen"].includes(query.get("audience")));
  const partyInfo = family && familyParty(ages, Number(guests));
  const [roof, setRoof] = useState(query.get("campSleep") === "roof" || (!query.get("campSleep") && pitch.sleep.includes("roof")));
  const estimate = pitch.sleep.includes(roof ? "roof" : "tent")
    ? pitchEstimate(pitch, Number(guests), Number(nights || 1), family ? ages : "")
    : guests && "Для этого типа палатки уточните возможность размещения и цену.";
  const date = checkedOn(arrival);
  const quantity = (value, one, many) => {
    const n = Number(value);
    return Number.isSafeInteger(n) && n > 0 ? `${n} ${n === 1 ? one : many}` : "";
  };
  const party = quantity(guests, "persona", "personas");
  const stay = quantity(nights, "noche", "noches");
  const host = pitchWhatsApp(pitch, contacts);
  const message = [
    `¡Hola! ¿Tienen disponibilidad para acampar${pitch.requestName ? " en " + pitch.requestName : ""}${date ? " el " + date.replaceAll(".", "/") : ""}${stay ? " por " + stay : ""}${party ? " para " + party : ""}?`,
    roof
      ? "¿Podemos abrir una tienda de techo sobre el carro en una parcela plana con espacio para la escalera?"
      : "¿Hay un lugar plano para armar una tienda de campaña en el suelo? ¿Se puede estacionar al lado?",
    "¿Hay una parcela privada y tranquila con buena vista? ¿Qué tan lejos quedan los baños y las duchas?",
    pitch.fire === "prohibited" ? "Entiendo que no se permiten fogatas. ¿Dónde se puede cocinar?"
      : pitch.fire === "group" ? "¿Podemos reservar el fogón para uso exclusivo de nuestro grupo? ¿Qué mínimo de personas piden y cuánto cuesta la leña?"
      : pitch.fire === "shared" ? "¿En qué horario se puede usar la zona común de fogatas?"
      : "¿Se permite hacer fogata en esas fechas? ¿El fogón está en la misma parcela y es de uso exclusivo? ¿Ofrecen leña?",
    "¿Hace falta un 4x4 después de la lluvia? ¿Me pueden enviar una foto de la parcela y la ubicación exacta de la entrada?",
    partyInfo?.ages ? `Edades de los niños en años cumplidos: ${partyInfo.ages.join(", ")}. ¿Qué tarifa se aplica a cada uno?`
      : family ? "¿Admiten niños y cuánto pagan según la edad?" : "",
    partyInfo?.ages && pitch.price?.family?.category === "national"
      ? "¿A quiénes se aplica la tarifa nacional y qué documento se necesita para acreditarla?" : "",
    "¿Cuánto cuesta la estancia completa, incluido el parqueo? ¿Qué incluye y a qué hora se puede entrar y salir? ¡Gracias!",
  ].filter(Boolean).join("\n");
  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setStatus("Скопировано");
    } catch {
      setStatus("Выделите и скопируйте текст вручную");
    }
  }
  return <>
  {estimate && <div className="stay-estimate" aria-live="polite">{estimate}</div>}
  <details className="host-questions">
    <summary>Вопросы хозяину на испанском</summary>
    <div className="host-controls" onChange={() => setStatus("")}>
      <label>Дата заезда<input type="date" value={arrival} onChange={event => setArrival(event.target.value)} /></label>
      <label>Ночей<input type="number" min="1" inputMode="numeric" value={nights} onChange={event => setNights(event.target.value)} /></label>
      <label>Всего гостей<input type="number" min="1" inputMode="numeric" value={guests} onChange={event => setGuests(event.target.value)} /></label>
      {family && <label>Возраст детей, лет<input type="text" value={ages} placeholder="Например, 3, 7"
        maxLength={100} onChange={event => setAges(event.target.value)} /></label>}
      <label>Спросить про палатку<select value={roof ? "roof" : "tent"} onChange={event => setRoof(event.target.value === "roof")}>
        <option value="tent">На земле</option>
        <option value="roof">На крыше</option>
      </select></label>
      <label className="host-family"><input type="checkbox" checked={family} onChange={event => setFamily(event.target.checked)} /> Едем с детьми</label>
    </div>
    {roof && !["guide", "host"].includes(pitch.roofEvidence?.kind) &&
      <div className="host-hint">Разрешение на палатку на крыше нужно уточнить у хозяина.</div>}
    {pitch.minGuests && Number(guests) > 0 && Number(guests) < pitch.minGuests &&
      <div className="host-hint">Для этой площадки указан минимум {pitch.minGuests} чел.</div>}
    <p lang="es">{message}</p>
    <div className="host-actions">
      <button className="button secondary" type="button" onClick={copyMessage}>Скопировать вопросы</button>
      {host && <a className="button primary" href={`${host.url}?text=${encodeURIComponent(message)}`}
        target="_blank" rel="noopener noreferrer">Открыть черновик в WhatsApp</a>}
    </div>
    {host && <div className="host-hint">Получатель — {host.name}. Текст можно проверить до отправки.</div>}
    <span role="status">{status}</span>
  </details>
  </>;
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
        {pitch.price?.family && <p><strong>С детьми</strong> · {familyRateText(pitch.price)}<br />
          <a href={sources[pitch.price.family.source].url} target="_blank" rel="noreferrer">Тариф по возрасту · {checkedOn(pitch.price.family.checked)}</a></p>}
        {pitch.price?.note && <p>{pitch.price.note}</p>}
        {pitch.notes && <p>{pitch.notes}</p>}
        {pitch.checked && <p className="check-date">Сверено {checkedOn(pitch.checked)}</p>}
        <SourceLinks ids={pitch.sources || []} sources={sources} />
        <HostQuestions pitch={pitch} contacts={record.dossier.contacts || []} query={query} key={record.id + query.toString()} />
      </li>)}
    </ul>
  </section>;
}
