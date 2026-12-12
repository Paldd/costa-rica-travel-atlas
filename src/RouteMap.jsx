import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Camera, Download } from "lucide-react";
import { createOsmMap, routePathStyle } from "./osmMap.js";
import { downloadGpx, openMapLines } from "./gpx.js";
import ActivityIcon from "./ActivityIcon.jsx";
import { SupplyList, SupplySwitch } from "./RoadSupplies.jsx";
import { roadPlan, serviceLabel, serviceDistance, stageLine } from "./roadServices.js";

const mapUrl = ([lat, lon]) => `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;
const osmPointUrl = ([lat, lon]) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;

export default function RouteMap({ record, stops, track, line, lines, sources, renderPhoto, connectStops = true }) {
  const container = useRef(null);
  const markers = useRef([]);
  const mapView = useRef(null);
  const supplyMarkers = useRef(new Map());
  const [showSupplies, setShowSupplies] = useState(false);
  const [selected, setSelected] = useState(null);
  const [stageId, setStageId] = useState("");
  const stages = useMemo(() => (line?.stages || []).map(id => ({ id, ...lines[id] })), [line, lines]);
  // Mixed trips have rest days and days with more than one road or ferry.
  // A day without a road must export only its own waypoints.
  const days = useMemo(() => {
    const itinerary = record.stages || [];
    if (line && (!line.stages || !itinerary.some(stage => stage.segments?.length)
      || itinerary.every(stage => stage.segments?.length === 1))) return [];
    return itinerary.filter(stage => stage.points?.length).map(stage => ({
      id: `day-${stage.day}`,
      title: `День ${stage.day} · ${stage.title}`,
      points: stage.points,
      segments: stage.segments || [],
      route: stageLine(stage, line, lines, false),
      note: stage.note,
      stageSource: stage.sources?.[0],
    }));
  }, [record.stages, line, lines]);
  const findStage = id => days.find(day => day.id === id) || stages.find(stage => stage.id === id);
  const activeStage = findStage(stageId);
  const numberedStops = stops.map((stop, index) => ({ stop, index }));
  const stopsForStage = stage => stage
    ? stage.points.flatMap(point => numberedStops.filter(({ stop }) => stop.point === point))
    : numberedStops;
  const visibleStops = stopsForStage(activeStage);
  const exportLine = activeStage ? (activeStage.segments ? activeStage.route : activeStage) : line;
  const lineSource = sources[exportLine?.source];
  const stageSource = sources[activeStage?.stageSource];
  const supplies = useMemo(() => roadPlan(exportLine, lines), [exportLine, lines]);
  const exportTitle = activeStage?.title || record.title;
  const hasTracks = openMapLines(exportLine, lines, sources).length > 0;

  function showStop(index) {
    const map = mapView.current?.map;
    const marker = markers.current[index];
    if (!map || !marker) return;
    const center = marker.getLatLng();
    const overlaps = markers.current.some(other => other !== marker
      && map.project(other.getLatLng()).distanceTo(map.project(center)) < 28);
    if (overlaps) map.setView(center, Math.max(17, map.getZoom()), { animate: false });
    marker.openPopup();
    setSelected(index);
  }

  useEffect(() => {
    const map = createOsmMap(container.current);

    const positions = stops.map(stop => stop.coords);
    const bounds = L.latLngBounds(positions);
    const paths = (line?.stages ? stages : line ? [line] : []).map(stage => {
      const layer = L.polyline(stage.coords, routePathStyle(stage.water)).addTo(map);
      bounds.extend(layer.getBounds());
      return { id: stage.id, layer };
    });
    mapView.current = { map, paths, bounds };
    if (line) {
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 17 });
    } else if (positions.length > 1) {
      if (connectStops) L.polyline(positions, { color: "#874916", weight: 3, dashArray: "6 8", interactive: false }).addTo(map);
      map.fitBounds(positions, { padding: [30, 30], maxZoom: 14 });
    } else {
      map.setView(positions[0], 15);
    }

    const groups = new Map();
    stops.forEach((stop, index) => {
      const key = stop.coords.join(",");
      const group = groups.get(key) || [];
      group.push(index);
      groups.set(key, group);
    });
    const mappedMarkers = Array(stops.length);
    for (const group of groups.values()) {
      const index = group[0];
      const stop = stops[index];
      const popup = document.createElement("span");
      popup.textContent = stop.name;
      const marker = L.marker(stop.coords, {
        icon: L.divIcon({ className: "route-map-marker", html: group.map(i => i + 1).join("·"), iconSize: [group.length > 1 ? 39 : 27, 27] }),
        title: stop.name,
      }).addTo(map).bindPopup(popup);
      marker.on("popupopen", () => setSelected(index));
      group.forEach(i => { mappedMarkers[i] = marker; });
    }
    markers.current = mappedMarkers;

    return () => {
      markers.current = [];
      mapView.current = null;
      map.remove();
    };
  }, [stops, line, stages, connectStops]);

  useEffect(() => {
    if (!showSupplies || !supplies?.items.length) return;
    const map = mapView.current.map;
    const group = L.layerGroup().addTo(map);
    const pins = supplyMarkers.current;
    for (const item of supplies.items) {
      const title = serviceLabel(item) + " · " + item.name;
      const popup = document.createElement("span");
      popup.textContent = title + " · " + serviceDistance(item);
      const icon = L.divIcon({
        className: "road-pin " + item.kind,
        html: item.kind === "fuel" ? "АЗС" : "М",
        iconSize: [27, 23],
      });
      const marker = L.marker(item.coords, { icon, title, zIndexOffset: -100 })
        .addTo(group).bindPopup(popup);
      marker.on("popupopen", () => setSelected(null));
      pins.set(item.id, marker);
    }
    return () => {
      pins.clear();
      group.remove();
    };
  }, [showSupplies, supplies, stops, line, stages, connectStops]);

  function showSupply(item) {
    const marker = supplyMarkers.current.get(item.id);
    if (!marker) return;
    container.current.scrollIntoView({ block: "center" });
    mapView.current.map.setView(item.coords, 17, { animate: false });
    marker.openPopup();
  }

  function focusStage(id) {
    setStageId(id);
    setSelected(null);
    const view = mapView.current;
    if (!view) return;
    const stage = findStage(id);
    view.map.closePopup();
    const dayStops = stopsForStage(stage);
    const bounds = stage ? L.latLngBounds(dayStops.map(({ stop }) => stop.coords)) : view.bounds;
    for (const path of view.paths) {
      const onRoute = path.id === id || stage?.segments?.includes(path.id);
      path.layer.setStyle({ opacity: !id || onRoute ? 1 : line?.alternatives || stage?.segments ? 0 : 0.28 });
      if (id && onRoute) {
        path.layer.bringToFront();
        bounds.extend(path.layer.getBounds());
      }
    }
    if (days.length || !line || line.network || line.alternatives) {
      const dayMarkers = new Set(dayStops.map(({ index }) => markers.current[index]));
      for (const marker of new Set(markers.current)) {
        if (dayMarkers.has(marker)) marker.addTo(view.map);
        else marker.remove();
      }
    }
    view.map.fitBounds(bounds, { padding: [30, 30], maxZoom: 17 });
  }

  return <section className="route-map" aria-label="Карта маршрута">
    <div className="route-map-heading">
      <h2>{line?.network ? "Карта троп" : stops.length === 1 ? "Точка на карте" : line || connectStops ? "Карта маршрута" : "Ориентиры на карте"}</h2>
      <button type="button" className="button secondary" onClick={() => {
        const suffix = activeStage ? `-${activeStage.id}` : "";
        downloadGpx(`${record.id}${suffix}.gpx`, exportTitle,
          [{ title: exportTitle, line: exportLine, includeServices: showSupplies, stops: visibleStops.map(({ stop }) => stop),
            accessNote: record.dossier.accessNotice?.title }], { lines, sources });
      }}><Download size={16} aria-hidden="true" /> {hasTracks ? "Скачать GPX" : "Скачать точки GPX"}</button>
    </div>
    {(stages.length > 0 || days.length > 0) && <div className="route-map-stage">
      <label>{line?.alternatives ? "Вариант на карте" : "Участок на карте"}
        <select value={stageId} onChange={event => focusStage(event.target.value)}>
          <option value="">{line?.alternatives ? "Все варианты" : line?.network ? "Все участки" : "Весь маршрут"}</option>
          {days.length > 0 && <optgroup label="По дням">
            {days.map(day => <option key={day.id} value={day.id}>{day.title}</option>)}
          </optgroup>}
          {stages.length > 0 && <optgroup label="По участкам">
            {stages.map(stage => <option key={stage.id} value={stage.id}>{stage.title}</option>)}
          </optgroup>}
        </select>
      </label>
      {stageSource && <a href={stageSource.url} target="_blank" rel="noopener noreferrer">{line?.network ? "О тропах" : line?.alternatives ? "О варианте" : "Описание этапа"} ↗</a>}
    </div>}
    <SupplySwitch plan={supplies} enabled={showSupplies} toggle={setShowSupplies} />
    <div className="route-map-layout">
      <div ref={container} className="route-map-canvas" aria-label="Интерактивная карта" />
      <ol className="route-map-stops">
        {visibleStops.map(({ stop, index }) => <li key={`${stop.point}-${index}`}>
          <button type="button" aria-pressed={selected === index} onClick={() => showStop(index)}>
            <span className="stop-number" aria-hidden="true">{index + 1}</span>
            {stop.activity && <ActivityIcon activity={stop.activity} size={15} />}
            <span><strong>{stop.name}</strong><small>{stop.role}</small></span>
            {stop.photo && <Camera className="point-photo-icon" size={16} aria-hidden="true" />}
          </button>
          {stop.note && <p>{stop.note}</p>}
          {selected === index && stop.photo && renderPhoto(stop.photo)}
          <div className="point-links">
            <a href={mapUrl(stop.coords)} target="_blank" rel="noopener noreferrer">Открыть точку</a>
            <a href={stop.source === "osm-cr-points" ? osmPointUrl(stop.coords) : sources[stop.source].url}
              target="_blank" rel="noopener noreferrer">Источник координат</a>
          </div>
        </li>)}
      </ol>
    </div>
    {showSupplies && Boolean(supplies?.items.length) && <SupplyList plan={supplies} sources={sources} focus={showSupply} />}
    <div className="route-map-links">
      {activeStage?.segments && !exportLine ? <span>{activeStage.note} В GPX только точки этого дня.</span>
        : line ? <span>{activeStage?.note || line.note} <a href={lineSource.url} target="_blank" rel="noopener noreferrer">
        {line.source === "osm-cr-points" ? "Данные маршрута © OpenStreetMap" : lineSource.title} ↗
      </a></span>
        : stops.length > 1 && connectStops && <span>Пунктир показывает порядок остановок.{record.dossier?.trackKind && " По ссылке открывается трек или схема у источника."}</span>}
      {track && track.url !== lineSource?.url && <a href={track.url} target="_blank" rel="noopener noreferrer">{track.title} ↗</a>}
    </div>
  </section>;
}
