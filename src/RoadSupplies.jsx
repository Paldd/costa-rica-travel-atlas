import React from "react";
import { Fuel, MapPin, ShoppingBasket } from "lucide-react";
import { osmUrl, roadPlan, serviceDistance, serviceEvidence, serviceLabel, serviceUrl, stageLine, supplyNote } from "./roadServices.js";

function Counts({ plan }) {
  return <span className="road-counts">
    <span><Fuel size={16} aria-hidden="true" /> АЗС · {plan.fuel}</span>
    <span><ShoppingBasket size={16} aria-hidden="true" /> Магазины · {plan.markets}</span>
  </span>;
}

export function SupplySwitch({ plan, enabled, toggle }) {
  if (!plan) return null;
  if (!plan.items.length) return <p className="road-warning">{plan.warning}</p>;
  return <div className="road-switch">
    <label><input type="checkbox" checked={enabled} onChange={event => toggle(event.target.checked)} />
      На карте и в GPX <Counts plan={plan} />
    </label>
  </div>;
}

export function SupplyList({ plan, sources, focus }) {
  return <div className="road-supplies">
    {plan.warning && <p className="road-warning">{plan.warning}</p>}
    <p>{supplyNote}</p>
    <ul>{plan.items.map(item => {
      const Icon = item.kind === "fuel" ? Fuel : ShoppingBasket;
      return <li key={item.id}>
        <div className={"road-type " + item.kind}><Icon size={17} aria-hidden="true" />{serviceLabel(item)}</div>
        <strong>{item.name}</strong>
        <small>{serviceDistance(item)}</small>
        <small>{serviceEvidence(item)}</small>
        <div className="road-links">
          {focus && <button type="button" onClick={() => focus(item)} aria-label={"На карте · " + item.name}><MapPin size={14} aria-hidden="true" />Приблизить</button>}
          <a href={serviceUrl(item)} target="_blank" rel="noopener noreferrer">Google Maps ↗</a>
          <a href={sources[item.source].url} target="_blank" rel="noopener noreferrer">{item.kind === "fuel" ? "ARESEP" : "Сайт сети"} ↗</a>
          <a href={osmUrl(item)} target="_blank" rel="noopener noreferrer">© OSM ↗</a>
        </div>
      </li>;
    })}</ul>
  </div>;
}

export function StageSupplies({ stage, line, atlas, singleDay }) {
  const plan = roadPlan(stageLine(stage, line, atlas.lines, singleDay), atlas.lines);
  if (!plan) return null;
  if (!plan.items.length) return <p className="road-warning">{plan.warning}</p>;
  return <details className="stage-supplies">
    <summary>По пути <Counts plan={plan} /></summary>
    <SupplyList plan={plan} sources={atlas.sources} />
  </details>;
}
