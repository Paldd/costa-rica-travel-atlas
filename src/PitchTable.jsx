import React from "react";
import { Download, MapPin } from "lucide-react";
import { checkedOn, departurePoints, driveDuration } from "./weekend.js";
import { pitchCsv, pitchRows } from "./pitchTable.js";
import { downloadFile } from "./downloads.js";

export default function PitchTable({ records, criteria, sources, linkTo, distances }) {
  const rows = pitchRows(records, criteria, sources);
  const origin = departurePoints[criteria.origin];
  const labels = ["Площадка", "Дорога", "Костёр и соседи", "Тариф", "Удобства и связь"];
  const download = () => downloadFile("costa-rica-camping.csv", "text/csv;charset=utf-8",
    pitchCsv(rows, criteria.origin, window.location.href));
  return <section className="camp-compare" aria-label="Сравнение площадок">
    <div className="camp-compare-tools">
      <p><strong>Площадок в подборке · {rows.length}</strong>
        <br />Дорога от {origin} до указанного ориентира без пробок. Тарифы приведены с единицами расчёта.</p>
      <button className="button secondary" type="button" onClick={download}>
        <Download size={16} aria-hidden="true" /> Скачать CSV
      </button>
    </div>
    <table>
      <thead><tr>{labels.map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map(({ record, pitch, drive, stop, pin, sleep, roofRef, fire, privacy, access, price, estimate, amenities, refs, contacts, ageSource, ageRate }) =>
        <tr key={record.id + ":" + pitch.name}>
          <th scope="row">
            <a href={linkTo(record.id)}>{pitch.name}</a>
            {record.native && <small lang="es">{record.native}</small>}
            <small>{sleep}</small>
            {roofRef && <small><a href={roofRef.url} target="_blank" rel="noopener noreferrer">
              Источник по автопалатке · {checkedOn(pitch.roofEvidence.checked)}
            </a></small>}
            {distances?.has(record.id) && <small>{distances.get(record.id).toFixed(1).replace(".", ",")} км по прямой</small>}
            <small>Сверено {checkedOn(pitch.checked)}</small>
          </th>
          <td data-label={labels[1]}>
            <strong>{drive ? "≈ " + driveDuration(drive.minutes) : "Время уточнить"}</strong>
            <small>{access || "Подъезд уточнить"}</small>
            {pin && <a className="camp-pin" href={pin} target="_blank" rel="noopener noreferrer">
              <MapPin size={14} aria-hidden="true" />{stop.name}
            </a>}
          </td>
          <td data-label={labels[2]}>
            <strong>{fire}</strong>
            <small>{privacy}</small>
            {pitch.minGuests && <small>Бронь от {pitch.minGuests} чел.</small>}
            <details><summary>Условия</summary>{pitch.notes}
              {stop?.note && <small><strong>Ориентир на карте.</strong> {stop.note}</small>}
              <small>{record.conditions}</small>
              {refs.map(s => <small key={s.id}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></small>)}
            </details>
          </td>
          <td data-label={labels[3]}><strong>{price || "По запросу"}</strong>
            {estimate && <div className="stay-estimate">{estimate}</div>}
            {ageSource && <small><a href={ageSource.url} target="_blank" rel="noreferrer">Детский тариф · {checkedOn(pitch.price.family.checked)}</a> · {ageRate}</small>}
            {pitch.price?.note && <small>{pitch.price.note}</small>}
          </td>
          <td data-label={labels[4]}>{amenities || "Уточнить у хозяина"}
            {contacts.length > 0 && <details><summary>Контакты</summary>
              {contacts.map((c, i) => <div key={i}><strong>{c.name}</strong>
                {c.phone && <small>{c.phone}</small>}
                {c.email && <small>{c.email}</small>}
                {c.whatsapp && <small><a target="_blank" rel="noopener noreferrer" href={c.whatsapp}>WhatsApp</a></small>}
                {c.url && c.url !== c.whatsapp && <small>
                  <a target="_blank" rel="noopener noreferrer" href={c.url}>
                    {c.url.startsWith("https://wa.me/") ? "WhatsApp" : "Страница контакта"}
                  </a>
                </small>}
                <small>{c.note}</small>
              </div>)}
            </details>}
          </td>
        </tr>)}</tbody>
    </table>
  </section>;
}
