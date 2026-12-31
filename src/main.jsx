import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, Clock3, Compass, List,
  Map as MapIcon, MapPin, Mountain, Plus, Search, Users, CarFront, ChevronDown, Camera, CirclePlay, X,
} from "lucide-react";
import {
  accessModes, activities, audiences, chosenActivities, countries, difficulty, durationLabel, filters, fold, isAreaSearch, kinds,
  lodging, mapsLink, matchingClosures, nearbySearch, postTopics, publisherCards, regions, resolveRecordId, routeShapes, searchRadii, secondaryFilters, sourceKinds, visibleRecords,
} from "./catalog.js";
import {
  campTripDays, checkedOn, departurePoints, driveDuration, driveLimits, lodgingLimits, matchingCampTrips, matchingLodging, matchingOutings, matchingPitches, pitchAccess, pitchAmenities, pitchFire, pitchPrivacy, pitchSleep,
  bikeAccessLabels, upcomingFriday, weekendCriteria,
} from "./weekend.js";
import TripCamping from "./TripCamping.jsx";
import { CampOutings, NearbyLodging, OutingFilters } from "./CampOutings.jsx";
import { CampPitches, DepartureEstimates, FamilyPricing, RoutePlanningNotes } from "./RecordConditions.jsx";
import { addRouteToTrip, editTrip, initialTripPlans, newTrip, resolveTripRoutes, saveTripPlans, selectNewTrip } from "./tripPlans.js";
import ActivityIcon, { mainActivity } from "./ActivityIcon.jsx";
import AccessNotice from "./AccessNotice.jsx";
import RoutePreview from "./RoutePreview.jsx";
import { downloadFile } from "./downloads.js";
import { accessLabel, collections, combinedTopics, formatLabels, libraryPosts, matchesAuthor, postCsv, postQuery, profileCsv, provenance } from "./postLibrary.js";
import "./styles.css";

const PitchTable = lazy(() => import("./PitchTable.jsx"));
const AtlasMap = lazy(() => import("./AtlasMap.jsx"));
import { StageSupplies } from "./RoadSupplies.jsx";
const RouteMap = lazy(() => import("./RouteMap.jsx"));
const TripPlanner = lazy(() => import("./TripPlanner.jsx"));
const asset = name => import.meta.env.BASE_URL + name;
const nav = { catalog: "Каталог", expeditions: "Экспедиции", trips: "Мои поездки", saved: "Сохранённое", sources: "Источники" };
const heroImage = { file: "arenal.jpg", alt: "Иллюстрация вулкана Ареналь над тропическим лесом" };
const pictures = {
  "sabana-oka": { file: "sabana.jpg", alt: "Иллюстрация открытого горного ландшафта Таламанки", caption: "Иллюстрация ландшафта" },
  chirripo: { file: "chirripo.jpg", alt: "Иллюстрация высокогорного парамо Чиррипо", caption: "Иллюстрация ландшафта" },
  "marino-ballena": { file: "uvita.jpg", alt: "Иллюстрация берега Марино-Бальена в районе Увиты", caption: "Иллюстрация ландшафта" },
  "las-trillizas-roofcamp": { file: "trillizas-roof-illustration.jpg", alt: "Иллюстрация машины с палаткой на крыше в горной местности", caption: "Иллюстрация снаряжения · ImageGen" },
};
const prominent = ["sabana-oka", "chirripo", "marino-ballena"];
const frontierQuery = new URLSearchParams({ activity: "border" });
const placeInPlanner = id => urlFor("place", new URLSearchParams({ from: "trips" }), id);
const photoFor = row => row.dossier?.photos?.[0] ?? row.dossier?.stageCover ?? pictures[row.id];

function readRoute() {
  const [name = "catalog", query = ""] = window.location.hash.slice(1).split("?", 2);
  const [page, id] = name.split("/");
  return {
    page: page in nav || page === "place" ? page : "catalog",
    id,
    filters: new URLSearchParams(query),
  };
}

function urlFor(page, query = new URLSearchParams(), id = "") {
  const suffix = query.toString();
  return `#${page}${id ? "/" + id : ""}${suffix ? "?" + suffix : ""}`;
}

function useRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const update = () => setRoute(readRoute());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  function updateFilters(query) {
    history.replaceState(null, "", urlFor(route.page, query));
    setRoute(readRoute());
  }
  return [route, updateFilters];
}

function initialSaves() {
  try {
    const saved = JSON.parse(window.localStorage.getItem("cr-atlas-saved") || "[]");
    return new Set(Array.isArray(saved) ? saved.filter(id => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function External({ href, children, className }) {
  return <a className={className} href={href} target="_blank" rel="noopener noreferrer">{children}<ArrowUpRight size={15} aria-hidden="true" /></a>;
}

function Header({ page, saved }) {
  return <header className={`site-header ${page === "place" ? "dark-header" : ""}`}>
    <div className="wrap header-inner">
      <a className="brand" href="#catalog" aria-label="Атлас Коста-Рики, каталог">
        <Mountain aria-hidden="true" strokeWidth="1.25" />
        <span>Атлас Коста-Рики</span>
      </a>
      <nav aria-label="Разделы атласа">
        {Object.entries(nav).map(([key, label]) => <a key={key} href={urlFor(key)}
          aria-current={page === key || (key === "catalog" && page === "place") ? "page" : undefined}
          className={key === "saved" ? "saved-nav" : ""}>
          {key === "saved" && <Bookmark size={18} aria-hidden="true" />}
          {label}{key === "saved" && saved > 0 && <span className="nav-count">{saved}</span>}
        </a>)}
      </nav>
    </div>
  </header>;
}

function Hero() {
  function focusSearch() {
    const input = document.querySelector("#route-search");
    input?.scrollIntoView({ block: "center", behavior: "auto" });
    input?.focus({ preventScroll: true });
  }
  return <section className="hero">
    <div className="hero-copy">
      <h1>Куда поехать <br /><span>в Коста-Рике?</span></h1>
      <p>Походы, кемпинги и поездки от вулканов до океана.</p>
      <div className="hero-actions">
        <button type="button" className="button primary" onClick={focusSearch}>Найти маршрут</button>
        <a href="#expeditions" className="text-link">К экспедициям</a>
        <a href={urlFor("catalog", frontierQuery)} className="text-link">За границу</a>
      </div>
    </div>
    <figure className="hero-media">
      <img className="hero-photo" src={asset(`photos/${heroImage.file}`)} alt={heroImage.alt} fetchPriority="high" />
      <figcaption>Вулкан Ареналь · иллюстрация</figcaption>
    </figure>
  </section>;
}

function SelectFilter({ filter, query, change }) {
  return <label className="select-filter">
    <span className="visually-hidden">{filter.label}</span>
    <select aria-label={filter.label} value={query.get(filter.key) || ""} onChange={event => change(filter.key, event.target.value)}>
      <option value="">{filter.label}</option>
      {Object.entries(filter.options).map(([id, value]) => <option key={id} value={id}>{value}</option>)}
    </select>
    <ChevronDown size={16} aria-hidden="true" />
  </label>;
}

function NearbyControls({ row, query, setQuery, nearby }) {
  const stops = row.dossier.stops;
  const first = stops.find(stop => stop.point !== "lindora-public-start") || stops[0];
  const [local, setLocal] = useState({ point: first.point, radius: 10 });
  const point = nearby?.center.point || local.point;
  const radius = nearby?.radius || local.radius;
  const values = new URLSearchParams({ near: row.id, point, radius });
  function change(key, value) {
    if (!nearby) return setLocal(state => ({ ...state, [key]: value }));
    const next = new URLSearchParams(query);
    if (key) next.set(key, value);
    else for (const name of values.keys()) next.delete(name);
    setQuery(next);
  }
  return <section className="nearby-search" aria-label="Поиск поблизости">
    <div className="nearby-heading"><MapPin size={18} aria-hidden="true" />
      {nearby ? <a href={urlFor("place", query, row.id)}>{row.title}</a> : <strong>Что есть поблизости</strong>}
    </div>
    <div className="nearby-controls">
      <label>Остановка
        <select value={point} onChange={e => change("point", e.target.value)}>
          {stops.map((stop, idx) => <option key={stop.point} value={stop.point}>{idx + 1}. {stop.name}</option>)}
        </select>
      </label>
      <label>Радиус
        <select value={radius} onChange={e => change("radius", e.target.value)}>
          {searchRadii.map(km => <option key={km} value={km}>{km} км</option>)}
        </select>
      </label>
      {nearby ? <button className="quiet-button" type="button" onClick={() => change()}><X size={16} />Убрать радиус</button>
        : <a className="button primary" href={urlFor("catalog", values)}>Найти рядом <ArrowRight size={16} /></a>}
    </div>
    <p>По прямой до первой точки каждой карточки. Реальный путь может быть длиннее, особенно через горы и заливы.</p>
  </section>;
}

function SearchFilters({ query, setQuery, active, nearby }) {
  const [activityOpen, setActivityOpen] = useState(false);
  const hasDetails = secondaryFilters.some(filter => query.has(filter.key))
    || ["kmMin", "kmMax", "gainMin", "gainMax"].some(key => query.has(key));
  const [detailsOpen, setDetailsOpen] = useState(hasDetails);
  useEffect(() => {
    if (hasDetails) setDetailsOpen(true);
  }, [hasDetails]);
  const activityButton = useRef(null);
  const search = query.get("q") || "";
  const picked = chosenActivities(query);
  const weekend = weekendCriteria(query);
  const distanceLabel = weekend.kmMin !== null && weekend.kmMax !== null ? `${weekend.kmMin}–${weekend.kmMax} км`
    : weekend.kmMin !== null ? `От ${weekend.kmMin} км`
    : weekend.kmMax !== null ? `До ${weekend.kmMax} км` : "Расстояние";
  const quickTrips = [
    ["Финки на выходные", { q: "Финки на выходные" }],
    ["Автотуры по финкам", { q: "Автотуры по финкам" }],
    ["Сан-Вито и Кото-Брус", { q: "Сан-Вито и Кото-Брус" }],
    ["Бихагуа и Рио-Селесте", { q: "Бихагуа и Рио-Селесте" }],
    ["Сан-Карлос и Каньо-Негро", { q: "Сан-Карлос и Каньо-Негро" }],
    ["Мансанильо и Бананито", { q: "Мансанильо и Бананито" }],
    ["Аранхуэс · каньоны и походы", { q: "Аранхуэс" }],
    ["Где парк разрешает e-bike", { activity: "ebike", bikeAccess: "park", sort: "drive" }],
    ["Наземная палатка", { campSleep: "tent" }],
    ["Отдельная площадка для своей компании", { campSleep: "tent", campPrivacy: "private", sort: "drive" }],
    ["Палатка на крыше", { campSleep: "roof" }],
    ["Кемпинги с детским тарифом", { campFamily: "1", sort: "drive" }],
    ["Поездки по дням с палаткой на крыше", { kind: "trip", sleep: "roof", detail: "line" }],
    ["Автопалатка и костёр", { campSleep: "roof", campFire: "allowed", sort: "drive" }],
    ["Палатка на крыше и отель до 30 мин", { campSleep: "roof", lodgingMax: "30", sort: "drive" }],
    ["С крышей на выходные · e-bike до 30 мин", { campSleep: "roof", outing: "ebike", outingMax: "30", sort: "drive" }],
    ["Крышная палатка + личное кострище", { campSleep: "roof", campFire: "private" }],
    ["В пятницу · пешком 15–20 км · до часа от Линдоры", {
      activity: "hiking", kmMin: "15", kmMax: "20", driveMax: "60", date: upcomingFriday(),
    }],
  ];
  function change(key, value) {
    const next = new URLSearchParams(query);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "outing") next.delete("outingBike");
    if (key === "date" && !value) next.delete("scheduled");
    if (key === "km") {
      next.delete("kmMin");
      next.delete("kmMax");
    }
    if (key === "kmMin" || key === "kmMax") next.delete("km");
    if (key === "campSleep") next.delete("sleep");
    if (key === "sleep") next.delete("campSleep");
    if (key === "sleep" || (key === "campSleep" && value !== "roof")) next.delete("roofProof");
    if (key === "roofProof" && value) {
      next.delete("sleep");
      next.set("campSleep", "roof");
    }
    setQuery(next);
  }
  function chooseTrip(values) {
    const next = new URLSearchParams(values);
    if (query.has("view")) next.set("view", query.get("view"));
    if (nearby && !values.driveMax) {
      for (const name of ["near", "point", "radius"]) if (query.has(name)) next.set(name, query.get(name));
    }
    setDetailsOpen(next.has("kmMin"));
    setQuery(next);
  }
  function toggleAmenity(id) {
    const next = new URLSearchParams(query);
    if (weekend.amenities.includes(id)) next.delete("amenity", id);
    else next.append("amenity", id);
    setQuery(next);
  }
  function toggleActivity(id) {
    const next = new URLSearchParams(query);
    const selected = picked.includes(id) ? picked.filter(item => item !== id) : [...picked, id];
    next.delete("activity");
    if (!selected.some(item => ["ebike", "mtb"].includes(item))) next.delete("bikeAccess");
    for (const value of selected) next.append("activity", value);
    setQuery(next);
  }
  function closeActivities() {
    setActivityOpen(false);
    activityButton.current?.focus();
  }
  return <section className="search-area" aria-label="Фильтры каталога">
    {nearby && <NearbyControls key={nearby.base.id} row={nearby.base} query={query} setQuery={setQuery} nearby={nearby} />}
    <label className="search-box" htmlFor="route-search">
      <Search size={23} strokeWidth={1.6} aria-hidden="true" />
      <span className="visually-hidden">Поиск маршрута, места или активности</span>
      <input id="route-search" type="search" placeholder="Поиск маршрута, места или активности"
        value={search} onChange={event => change("q", event.target.value)} />
    </label>
    <div className="weekend-presets" aria-label="Готовые подборки" role="group">
      {quickTrips.map(([label, values]) => <button key={label} className="weekend-preset" type="button"
        onClick={() => chooseTrip(values)}>{label}</button>)}
    </div>
    {weekend.sleep === "roof" && !weekend.fire && <p className="weekend-hint">
      <a href="#expeditions?activity=rooftent">Поездки с палаткой на крыше</a>
      {" · "}<a href="#place/lindora-angelina-retos-prusia-2">2 дня на e-MTB и пешком у Ирасу</a>
      {" · "}<a href="#place/lindora-pavona-boat-canoe-3">3 дня с лодкой и каноэ в Тортугеро</a>
      {" · "}<a href="#place/lindora-irazu-turrialba-roof-3">3 дня у Ирасу и Турриальбы</a>
      {" · "}<a href="#place/lindora-castillo-rio-chiquito-3">3 дня от Ареналя до Монтеверде</a>
      {" · "}<a href="#place/lindora-dominical-nauyaca-3">3 дня на южном побережье</a>
      {" · "}<a href="#place/lindora-poas-san-vicente-sarapiqui-roof-4">4 дня через Поас и Сарапики</a>
      {" · "}<a href="#place/lindora-arenal-three-farms-4">4 дня у Ареналя</a>
      {" · "}<a href="#place/lindora-grecia-miramar-monteverde-roof-5">5 дней через Гресию и Монтеверде</a>
      {" · "}<a href="#place/lindora-overland-two-coasts-21">21 день между двумя побережьями</a>
    </p>}
    {weekend.sleep === "tent" && !weekend.fire && <p className="weekend-hint">
      <a href="#place/lindora-ujarras-cachi-camp-2">Частное ранчо и скала в Качи</a>
      {" · "}<a href="#place/lindora-ranoyoca-el-iral-2">Коронадо и пеший круг 15 км</a>
      {" · "}<a href="#place/lindora-acosta-la-troja-camp-2">2 дня на финке в Акосте</a>
      {" · "}<a href="#place/lindora-katira-tent-2">2 дня у Рио-Селесте</a>
      {" · "}<a href="#place/lindora-bagaces-miravalles-katira-3">3 дня между термами и водопадами</a>
    </p>}
    <div className="drive-filters">
      <label>Откуда едем
        <select value={weekend.origin} onChange={event => change("origin", event.target.value === "lindora" ? "" : event.target.value)}>
          {Object.entries(departurePoints).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label>Время в дороге
        <select value={weekend.driveMax || ""} onChange={event => change("driveMax", event.target.value)}>
          <option value="">Любое время</option>
          {Object.entries(driveLimits).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label>Дата поездки
        <input type="date" value={query.get("date") || ""} onChange={event => change("date", event.target.value)} />
      </label>
      <label>Порядок
        <select value={query.get("sort") === "drive" ? "drive" : ""} onChange={event => change("sort", event.target.value)}>
          <option value="">{nearby ? "По радиусу" : "По умолчанию"}</option>
          <option value="drive">{nearby ? "По времени от старта" : "Ближайшие"}</option>
        </select>
      </label>
      {weekend.date && <div className="schedule-filter">
        <label>
          <input type="checkbox" checked={weekend.scheduledOnly}
            onChange={event => change("scheduled", event.target.checked ? "1" : "")} />
          Только по опубликованному графику на {checkedOn(query.get("date"))}
        </label>
        <p className="weekend-hint">{weekend.scheduledOnly
          ? "Показаны места и выезды, у которых эта дата входит в график. Наличие мест уточните при записи."
          : "В подборке есть места без расписания. Закрытые на эту дату исключены."}</p>
      </div>}
      <p className="weekend-hint">Время до указанной точки без пробок, очередей и погранпереходов.
        {query.get("sort") === "drive" && !weekend.driveMax && " Места без расчёта показаны в конце."}</p>
    </div>
    <div className="filter-row">
      {filters.map(filter => filter.key === "activity"
        ? <button key={filter.key} ref={activityButton} type="button" className="select-filter activity-filter"
            aria-expanded={activityOpen} aria-controls="activity-options" onClick={() => setActivityOpen(open => !open)}>
            <span>{filter.label}{picked.length > 0 && ` (${picked.length})`}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        : <SelectFilter key={filter.key} filter={filter} query={query} change={change} />)}
    </div>
    <div id="activity-options" className="activity-options" hidden={!activityOpen}
      onKeyDown={event => { if (event.key === "Escape") closeActivities(); }}>
      {activityOpen && <><div className="activity-options-header">
        <p id="activity-instructions">В подборку войдут места и маршруты со всеми выбранными активностями.</p>
        <button type="button" className="quiet-button" onClick={closeActivities}>Готово</button>
      </div>
      <div className="activity-choices" role="group" aria-label="Выбрать активности" aria-describedby="activity-instructions">
        {Object.entries(activities).map(([id, label]) => <label key={id}>
          <input type="checkbox" checked={picked.includes(id)} onChange={() => toggleActivity(id)} />
          <ActivityIcon activity={id} size={15} />
          <span>{label}</span>
        </label>)}
      </div></>}
    </div>
    {picked.length > 0 && <ul className="activity-selection" aria-label="Выбранные активности">
      {picked.map(id => <li key={id}><button type="button" aria-label={`Убрать активность ${activities[id]}`} onClick={() => toggleActivity(id)}>
        {activities[id]}<X size={14} aria-hidden="true" />
      </button></li>)}
    </ul>}
    {(picked.includes("ebike") || picked.includes("mtb") || weekend.bikeAccess) &&
      <div className="bike-filter"><SelectFilter filter={{ key: "bikeAccess", label: "Условия для e-bike", options: bikeAccessLabels }}
        query={query} change={change} /></div>}
    <details className="extra-filters camp-filters" open={weekend.strictCamp ? true : undefined}>
      <summary>Условия кемпинга <ChevronDown size={14} aria-hidden="true" /></summary>
      <div className="camp-filter-fields">
        <SelectFilter filter={{ key: "campSleep", label: "Вид палатки", options: pitchSleep }} query={query} change={change} />
        {weekend.sleep === "roof" && <SelectFilter filter={{ key: "roofProof", label: "Крыша указана в источнике", options: {
          host: "По данным хозяев", guide: "По путеводителю", vehicle: "Только въезд · крышу уточнить",
        } }} query={query} change={change} />}
        <SelectFilter filter={{ key: "campFire", label: "Кострище", options: {
          allowed: "Костёр разрешён · любой формат", private: pitchFire.private, group: pitchFire.group, shared: pitchFire.shared,
          designated: "Есть выделенное место", permitted: pitchFire.permitted,
          prohibited: pitchFire.prohibited, unknown: pitchFire.unknown,
        } }} query={query} change={change} />
        <SelectFilter filter={{ key: "campPrivacy", label: "Приватность", options: {
          private: pitchPrivacy.private, shared: pitchPrivacy.shared,
        } }} query={query} change={change} />
        <SelectFilter filter={{ key: "campAccess", label: "Подъезд к площадке", options: pitchAccess }} query={query} change={change} />
        <label className="weekend-number">Сколько вас
          <input type="number" min="1" step="1" inputMode="numeric" placeholder="Гостей" aria-describedby="guests-hint"
            value={query.get("campGuests") || ""} onChange={event => change("campGuests", event.target.value)} />
        </label>
        <label className="weekend-number">Сколько ночей
          <input type="number" min="1" step="1" inputMode="numeric" placeholder="1" aria-describedby="guests-hint"
            value={query.get("campNights") || ""} onChange={event => change("campNights", event.target.value)} />
        </label>
        <label className="weekend-number">Тариф до, ₡
          <input type="number" min="0" step="any" inputMode="decimal" value={query.get("campPriceMax") || ""}
            onChange={event => change("campPriceMax", event.target.value)} />
        </label>
      </div>
      <FamilyPricing fields={query} change={change} />
      <div className="camp-filter-fields">
        <SelectFilter filter={{ key: "lodgingMax", label: "Запасной ночлег", options: lodgingLimits }} query={query} change={change} />
        <SelectFilter filter={{ key: "campTrip", label: "Поездки через кемпинг", options: campTripDays }} query={query} change={change} />
      </div>
      {weekend.lodgingMax && <p className="weekend-hint">Показаны кемпинги с отелем или домиком в пределах выбранного времени на машине. Учитываем состав поездки. Наличие номеров уточните у хозяев.</p>}
      {weekend.campTrip && <p className="weekend-hint">Кемпинг входит в план поездки. Условия площадки относятся к этой остановке. Если выбираете занятия поблизости, их можно добавить отдельно.</p>}
      <OutingFilters query={query} change={change} />
      <fieldset className="camp-amenities">
        <legend>На одной площадке</legend>
        <div>
          {Object.entries(pitchAmenities).map(([id, label]) => <label key={id}>
            <input type="checkbox" checked={weekend.amenities.includes(id)} onChange={() => toggleAmenity(id)} />
            {label}
          </label>)}
        </div>
      </fieldset>
      {weekend.sleep === "roof" && <p className="weekend-hint">{weekend.roofProof === "vehicle"
        ? "Здесь подтверждён въезд в лагерь. До поездки спросите, можно ли раскрыть палатку на крыше и выдвинуть лестницу."
        : "В этой подборке палатка на крыше прямо упомянута в источнике. Личное кострище проверяем отдельно для той же площадки."}</p>}
      <p id="guests-hint" className="weekend-hint">По умолчанию считаем одну ночь. «Тариф до» сравнивает базовую ставку. Площадки с большим минимумом гостей скроем.</p>
      <p className="weekend-hint">Тариф может быть за человека, площадку или ночь. Единица расчёта указана в карточке.</p>
    </details>
    <div className="filter-subrow">
      <details className="extra-filters" open={detailsOpen} onToggle={event => setDetailsOpen(event.currentTarget.open)}>
        <summary>{distanceLabel} · Набор высоты, ночёвка и карта <ChevronDown size={14} aria-hidden="true" /></summary>
        <div className="distance-filters">
          <label className="weekend-number">Длина от, км
            <input type="number" min="0" step="any" inputMode="decimal" value={query.get("kmMin") || ""}
              onChange={event => change("kmMin", event.target.value)} />
          </label>
          <label className="weekend-number">Длина до, км
            <input type="number" min="0" step="any" inputMode="decimal" value={query.get("kmMax") || ""}
              onChange={event => change("kmMax", event.target.value)} />
          </label>
          <label className="weekend-number">Набор от, м
            <input type="number" min="0" step="1" inputMode="numeric" value={query.get("gainMin") || ""}
              onChange={event => change("gainMin", event.target.value)} />
          </label>
          <label className="weekend-number">Набор до, м
            <input type="number" min="0" step="1" inputMode="numeric" value={query.get("gainMax") || ""}
              onChange={event => change("gainMax", event.target.value)} />
          </label>
          {weekend.gainMin !== null && weekend.gainMax !== null && weekend.gainMin > weekend.gainMax &&
            <p className="weekend-hint" role="status">Минимальный набор больше максимального.</p>}
          {weekend.kmMin !== null && weekend.kmMax !== null && weekend.kmMin > weekend.kmMax &&
            <p className="weekend-hint" role="status">Минимальная длина больше максимальной.</p>}
        </div>
        <div>
          {secondaryFilters.map(filter => <SelectFilter key={filter.key} filter={filter} query={query} change={change} />)}
        </div>
        <p className="weekend-hint">При выборе набора высоты или формы маршрута остаются только треки с этими данными.</p>
      </details>
      {active && <button className="quiet-button" type="button" onClick={() => setQuery(new URLSearchParams())}><X size={15} aria-hidden="true" /> Сбросить фильтры</button>}
    </div>
  </section>;
}

function SaveButton({ row, saved, toggle, large = false }) {
  const active = saved.has(row.id);
  return <button type="button" className={large ? "save-button save-wide" : "save-button"}
    onClick={() => toggle(row.id)} aria-pressed={active}
    aria-label={active ? `Убрать из сохранённых: ${row.title}` : `Сохранить: ${row.title}`}>
    <Bookmark size={large ? 19 : 21} strokeWidth={1.5} fill={active ? "currentColor" : "none"} aria-hidden="true" />
    {large && (active ? "Сохранено" : "Сохранить")}
  </button>;
}

function RouteCard({ row, lines, context, saved, toggle, weekend, kmAway, outingIndex }) {
  const dayChoices = weekend.outing.active && matchingOutings(row, outingIndex, weekend.outing);
  const tripChoices = weekend.campTrip && matchingCampTrips(row, outingIndex, weekend);
  const lodgingChoices = weekend.lodgingMax && matchingLodging(row, outingIndex, weekend);
  const photo = photoFor(row);
  const [failedPhoto, setFailedPhoto] = useState(null);
  const activity = mainActivity(row);
  const { stops = [], galleries = [], videos = [], videoCollections = [] } = row.dossier || {};
  return <article className={`route-card region-${row.region}`}>
    <a className="card-photo" href={urlFor("place", context, row.id)} tabIndex={-1} aria-hidden="true">
      {photo && failedPhoto !== photo.file ? <>
        <img src={asset(`photos/${photo.file}`)} alt="" loading={prominent.includes(row.id) ? "eager" : "lazy"}
          onError={() => setFailedPhoto(photo.file)} />
        {photo.caption && <span>{photo.caption}</span>}
      </> : <RoutePreview row={row} lines={lines} />}
    </a>
    <div className="card-body">
      <div className="card-activity"><ActivityIcon activity={activity} size={17} />{activities[activity]}</div>
      <div className="card-heading">
        <h3><a href={urlFor("place", context, row.id)}>{row.title}</a></h3>
        <SaveButton row={row} saved={saved} toggle={toggle} />
      </div>
      <div className="card-meta">
        {Number.isFinite(kmAway) && <span className="nearby-distance">
          {kmAway === 0 ? "Та же точка" : kmAway < 0.1 ? "Менее 100 м по прямой" : kmAway.toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + " км по прямой"}
        </span>}
        <span><MapPin size={15} aria-hidden="true" />{row.countries?.length > 1 ? row.countries.map(id => countries[id]).join(" · ") : regions[row.region]}</span>
        <span><Mountain size={15} aria-hidden="true" />{difficulty[row.level]}</span>
        <span><Clock3 size={15} aria-hidden="true" />{durationLabel(row.days)}
          {Number.isFinite(row.distance) && <> · {String(row.distance).replace(".", ",")} км</>}
        </span>
        {row.dossier?.profile && <span className="profile-badge">
          ↑ {row.dossier.profile.gain.toLocaleString("ru-RU")} м
          {row.dossier.profile.shape && <> · {routeShapes[row.dossier.profile.shape]}</>}
        </span>}
      </div>
      <p>{row.summary}</p>
      {lodgingChoices?.length > 0 && <div className="outing-preview lodging-preview">
        <strong>Запасной ночлег · {driveDuration(lodgingChoices[0].minutes)}</strong>
        <a href={urlFor("place", context, lodgingChoices[0].id)}>{outingIndex.get(lodgingChoices[0].id).title}</a>
        <a href={urlFor("place", context, row.id)}>Открыть кемпинг и варианты ночлега · {lodgingChoices.length}</a>
      </div>}
      {tripChoices?.length > 0 && <div className="outing-preview camp-trip-preview">
        <strong>Поездки через кемпинг · {tripChoices.length}</strong>
        <a href={urlFor("place", context, tripChoices[0].id)}>{tripChoices[0].title}</a>
        {tripChoices.length > 1 && <a href={urlFor("place", context, row.id)}>Открыть все варианты</a>}
      </div>}
      {dayChoices?.length > 0 && <div className="outing-preview">
        <strong>Из лагеря · {driveDuration(dayChoices[0].minutes)}</strong>
        <a href={urlFor("place", context, row.id)}>{outingIndex.get(dayChoices[0].id).title}</a>
        {dayChoices.length > 1 && <small>Ещё вариантов · {dayChoices.length - 1}</small>}
      </div>}
      <RoutePlanningNotes record={row} origin={weekend.origin} date={weekend.date} guests={weekend.guests} nights={weekend.nights} ages={weekend.ages} pitch={matchingPitches(row, weekend)[0]} />
      <AccessNotice notice={row.dossier?.accessNotice} />
      <div className="card-media-meta">
        {stops.length > 0 && <span><MapIcon size={14} aria-hidden="true" />{stops.length === 1 ? "Точка на карте" : `Карта · ${stops.length}`}</span>}
        {(row.dossier?.photos?.length > 0 || row.dossier?.stageCover) && <span><Camera size={14} aria-hidden="true" />Фото</span>}
        {galleries.length > 0 && !row.dossier?.photos?.length && !row.dossier?.stageCover && <span><Camera size={14} aria-hidden="true" />Фотогалерея</span>}
        {videos.length > 0 && <span><CirclePlay size={14} aria-hidden="true" />{videos.length === 1 ? "Видео" : `Видео · ${videos.length}`}</span>}
        {!videos.length && videoCollections.length > 0 && <span><CirclePlay size={14} aria-hidden="true" />Видеоподборка</span>}
      </div>
    </div>
  </article>;
}

function DossierContacts({ contacts, sources }) {
  return <section className="dossier-contacts">
    <h2>Гиды, прокат и контакты</h2>
    <ul>
      {contacts.map(contact => {
        const href = contact.url || sources[contact.source].url;
        return <li key={contact.name}>
          <strong>{contact.name}</strong>
          <p>{contact.note}</p>
          <div className="dossier-links">
            <External href={href}>{href.startsWith("https://wa.me/") ? "WhatsApp" : "Сайт / условия"}</External>
            {contact.whatsapp && contact.whatsapp !== href && <External href={contact.whatsapp}>WhatsApp</External>}
            {contact.phone && <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>{contact.phone}</a>}
            {contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
          </div>
        </li>;
      })}
    </ul>
  </section>;
}

function RoutePhoto({ photo, className, loading, onError }) {
  return <figure className={className}>
    <img src={asset(`photos/${photo.file}`)} alt={photo.alt} loading={loading} onError={onError} />
    {photo.caption && <figcaption>
      {photo.caption}
      {photo.original && <> · <External href={photo.original}>{photo.author}</External>
        {" · "}<External href={photo.licenseUrl}>{photo.license}</External></>}
    </figcaption>}
  </figure>;
}

function videoPlayer(href) {
  const url = new URL(href);
  const host = url.hostname.replace(/^www\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  const id = host === "youtu.be" ? parts[0]
    : (host === "youtube.com" || host === "m.youtube.com") &&
      (url.searchParams.get("v") || (["shorts", "embed", "live"].includes(parts[0]) && parts[1]));
  if (/^[A-Za-z0-9_-]{11}$/.test(id || "")) {
    return {
      embed: `https://www.youtube-nocookie.com/embed/${id}`,
      poster: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    };
  }
  if (host === "player.vimeo.com" && /^\/video\/\d+$/.test(url.pathname)) {
    return { embed: href };
  }
  if (host === "video.wixstatic.com" && url.pathname.endsWith("/file.mp4")) {
    return { file: href };
  }
  return null;
}

function DossierMedia({ row, sources, byId, context }) {
  const [playing, setPlaying] = useState(null);
  const { photos = [], videos = [], galleries = [], videoCollections = [] } = row.dossier || {};
  const extraPhotos = photos.slice(1);
  const stopsWithMedia = (row.dossier?.mediaStops || []).map(id => byId.get(id));
  const hasStopVideo = stopsWithMedia.some(place => place.dossier.videos?.length);
  const country = row.countries?.[0] || "cr";
  const countryName = { cr: "Costa Rica", pa: "Panamá", ni: "Nicaragua" }[country];
  const query = encodeURIComponent(`${row.native.split(" · ")[0]} ${countryName}`);
  return <section className="dossier-section media-section">
    <h3>Фото и видео</h3>
    {extraPhotos.length > 0 && <div className="dossier-photo-grid">
      {extraPhotos.map(photo => <RoutePhoto key={photo.file} photo={photo} className="dossier-photo" loading="lazy" />)}
    </div>}
    {galleries.length > 0 && <ul className="media-list" aria-label="Галереи и фотоотчёты">
      {galleries.map(id => <li key={id}>
        <Camera size={19} aria-hidden="true" />
        <div><External href={sources[id].url}>{sources[id].title}</External><p>{sources[id].scope}</p></div>
      </li>)}
    </ul>}
    {videos.length > 0 && <ul className="media-list" aria-label="Видео">
      {videos.map(id => {
        const source = sources[id];
        const player = videoPlayer(source.url);
        return <li key={id}>
          <CirclePlay size={19} aria-hidden="true" />
          <div>
            <External href={source.url}>{source.title}</External>
            <p>{source.scope}</p>
            {player && <button type="button" className="quiet-button media-play"
              aria-expanded={playing === id} onClick={() => setPlaying(playing === id ? null : id)}>
              {playing !== id && player.poster && <img className="media-poster" src={player.poster} alt=""
                width={160} height={90} loading="lazy" referrerPolicy="no-referrer"
                onError={event => { event.currentTarget.hidden = true; }} />}
              <span>{playing === id ? "Свернуть плеер" : "Смотреть в карточке"}</span>
            </button>}
            {playing === id && (player.file
              ? <video className="media-player" aria-label={source.title} src={player.file} controls playsInline preload="metadata" />
              : <iframe className="media-player" title={source.title}
                src={player.embed} allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />)}
          </div>
        </li>;
      })}
    </ul>}
    {videoCollections.length > 0 && <ul className="media-list" aria-label="Видеоканалы и подборки">
      {videoCollections.map(id => <li key={id}>
        <CirclePlay size={19} aria-hidden="true" />
        <div><External href={sources[id].url}>{sources[id].title}</External><p>{sources[id].scope}</p></div>
      </li>)}
    </ul>}
    {stopsWithMedia.length > 0 && <details className="stage-media" open={videos.length === 0 && hasStopVideo ? true : undefined}>
      <summary>Фото и видео на остановках</summary>
      <ul className="media-list">
        {stopsWithMedia.map(place => {
          const media = place.dossier;
          const photo = media.photos?.[0];
          const showPhoto = photo && photo.file !== row.dossier.stageCover?.file &&
            !photos.some(item => item.file === photo.file);
          const gallery = sources[media.galleries?.find(id => !galleries.includes(id))];
          const video = sources[media.videos?.find(id => !videos.includes(id))];
          const collection = !video && sources[media.videoCollections?.find(id => !videoCollections.includes(id))];
          return <li key={place.id}>
            <MapPin size={18} aria-hidden="true" />
            <div className="stage-media-entry">
              <div>
                <a href={urlFor("place", context, place.id)}>{place.title}</a>
                <div className="dossier-links">
                  {photo && !showPhoto && <External href={photo.original}>Снимок остановки</External>}
                  {gallery && <External href={gallery.url}><Camera size={13} aria-hidden="true" />Фотогалерея</External>}
                  {video && <External href={video.url}><CirclePlay size={13} aria-hidden="true" />Видео</External>}
                  {collection && <External href={collection.url}><CirclePlay size={13} aria-hidden="true" />Видеоподборка</External>}
                </div>
              </div>
              {showPhoto && <RoutePhoto photo={photo} className="dossier-photo stage-photo" loading="lazy" />}
            </div>
          </li>;
        })}
      </ul>
    </details>}
    <div className="media-search">
      {!photos.length && !galleries.length && !row.dossier?.stageCover && <External href={mapsLink(row)}>Поиск фотографий места на карте</External>}
      {!videos.length && <External href={`https://www.youtube.com/results?search_query=${query}`}>Поиск видео по названию места</External>}
    </div>
  </section>;
}

function RouteReports({ row, sources }) {
  const posts = row.posts || [];
  const reports = (row.reportSources || []).map(id => sources[id]);
  const sourcesByUrl = new Map(reports.map(source => [source.url, source]));
  const postUrls = new Set(posts.map(post => post.url));
  if (!reports.length && !posts.length) return null;
  return <section className="dossier-section">
    <h3>Отзывы, отчёты и упоминания</h3>
    <ul className="dossier-videos">
      {reports.filter(source => !postUrls.has(source.url)).map(source => <li key={source.id}>
        <External href={source.url}>{source.title}</External><p>{source.scope}</p>
      </li>)}
      {posts.map(post => {
        const platform = /(^|\.)facebook\.com$/.test(new URL(post.url).hostname) ? "Facebook" : "Instagram";
        return <li key={post.url}>
          <External href={post.url}>{post.profile} · {platform}</External>
          <p>{sourcesByUrl.get(post.url)?.scope || "Публикация с упоминанием места"}</p>
        </li>;
      })}
    </ul>
  </section>;
}

function TrailProfile({ profile, source }) {
  const items = [
    ["Набор высоты", profile.gain.toLocaleString("ru-RU") + " м"],
    ["Спуск", Number.isFinite(profile.drop) && profile.drop.toLocaleString("ru-RU") + " м"],
    ["Маршрут", routeShapes[profile.shape]],
    ["Время автора с паузами", profile.minutes && driveDuration(profile.minutes)],
  ];
  return <section className="trail-profile" aria-label="Характеристики трека">
    <dl>{items.filter(([, value]) => value).map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {profile.terrain && <p>{profile.terrain}</p>}
    <External href={source.url}>{source.title}</External>
  </section>;
}

function TripVariants({ row, byId, filters, sources }) {
  const { title, source, options } = row.variants;
  const query = new URLSearchParams(filters);
  query.delete("campDay");
  return <nav className="trip-variants" aria-label={title}>
    <div>
      <h2>{title}</h2>
      {source && <External href={sources[source].url}>Смотреть ролик</External>}
    </div>
    <ul>{options.map(({ id, label, note }) => {
      const current = id === row.id;
      const content = <>
        <small>{durationLabel(byId.get(id).days)}{current && " · Выбрано"}</small>
        <strong>{label}{!current && <ArrowRight size={17} aria-hidden="true" />}</strong>
        <span>{note}</span>
      </>;
      return <li key={id}>{current
        ? <div aria-current="page">{content}</div>
        : <a href={urlFor("place", query, id)}>{content}</a>}</li>;
    })}</ul>
  </nav>;
}

function Detail({ row, atlas, route, saved, toggle, activePlan, addRoute, useTemplate }) {
  const [failedPhoto, setFailedPhoto] = useState(null);
  const query = new URLSearchParams(route.filters);
  const from = query.get("from");
  query.delete("from");
  const back = urlFor(Object.hasOwn(nav, from) ? from : "catalog", query);
  const photo = photoFor(row);
  const inTrip = activePlan?.days.some(day => day.entries.some(entry => entry.recordId === row.id));
  const byId = new Map(atlas.records.map(r => [r.id, r]));
  const dossier = row.dossier;
  const criteria = weekendCriteria(query);
  const areaQuery = row.area && new URLSearchParams({ q: row.area.query });
  const campTrips = matchingCampTrips(row, byId, criteria);
  const lodgingOptions = matchingLodging(row, byId, criteria);
  const line = atlas.lines?.[dossier?.line];
  const stats = [
    [Clock3, "Длительность", durationLabel(row.days) + (row.distance ? ` · ${String(row.distance).replace(".", ",")} км` : "")],
    [Mountain, "Сложность", difficulty[row.level]],
    [CarFront, "Подъезд", row.access.map(id => accessModes[id]).join(", ")],
    [Users, "С кем", row.audience.map(id => audiences[id]).join(", ")],
  ];
  return <>
    <a href={back} className="back-link"><ArrowLeft size={18} /> {from === "trips" ? "К моим поездкам" : from === "sources" ? "К публикациям" : "К каталогу"}</a>
    <section className="detail-hero">
      <div>
        <h1>{row.title}</h1>
        <p className="detail-location"><ActivityIcon activity={mainActivity(row)} />{row.countries?.length > 1 ? row.countries.map(id => countries[id]).join(" → ") : regions[row.region]} · {kinds[row.kind]}</p>
        <p className="native-name" lang="es">{row.native}</p>
        <p className="detail-intro">{row.summary}</p>
        <AccessNotice notice={dossier?.accessNotice} sources={atlas.sources} />
        <div className="detail-controls">
          <SaveButton row={row} saved={saved} toggle={toggle} large />
          <button type="button" className="save-button save-wide" onClick={() => {
            if (inTrip) window.location.hash = "trips";
            else addRoute(row.id);
          }}>
            {!inTrip && <Plus size={18} aria-hidden="true" />}{inTrip ? "Открыть поездку" : "Добавить в поездку"}
          </button>
          {row.stages?.length > 0 && <button type="button" className="save-button save-wide" onClick={() => useTemplate(row)}>
            Взять за основу поездки
          </button>}
        </div>
      </div>
      {photo && failedPhoto !== photo.file
        ? <RoutePhoto photo={photo} className="detail-photo" onError={() => setFailedPhoto(photo.file)} />
        : <RoutePreview row={row} lines={atlas.lines} />}
    </section>
    {areaQuery && <nav className="dossier-links area-links" aria-label="Поездки по району">
      <a href={urlFor("catalog", areaQuery)}>{row.area.title} · все варианты</a>
      <a href={urlFor("catalog", new URLSearchParams({ q: row.area.query, view: "map" }))}>Карта района</a>
    </nav>}
    {row.variants && <TripVariants row={row} byId={byId} filters={route.filters} sources={atlas.sources} />}
    <dl className="details-stats">
      {stats.map(([Icon, label, value]) => <div key={label}>
        <Icon size={26} strokeWidth={1.6} aria-hidden="true" />
        <div><dt>{label}</dt><dd>{value}</dd></div>
      </div>)}
    </dl>
    {row.bikeAccess && <section className={"bike-access " + row.bikeAccess.kind}>
      <h2>{bikeAccessLabels[row.bikeAccess.kind]}</h2>
      <p>{row.bikeAccess.notes}</p>
      <div className="dossier-links">
        {row.bikeAccess.sources.map(key => <External key={key} href={atlas.sources[key].url}>{atlas.sources[key].title}</External>)}
      </div>
      <small>Проверено {checkedOn(row.bikeAccess.checked)}</small>
    </section>}
    {dossier?.profile && <TrailProfile profile={dossier.profile} source={atlas.sources[dossier.profile.source]} />}
    {Boolean(dossier?.stops.length) && <Suspense fallback={<p role="status">Загружаем карту…</p>}>
      <RouteMap key={row.id} record={row} stops={dossier.stops} track={atlas.sources[dossier.track]} line={line}
        lines={atlas.lines} sources={atlas.sources} connectStops={dossier.connectStops}
        renderPhoto={photo => <RoutePhoto photo={photo} className="stop-photo" loading="lazy" />} />
    </Suspense>}
    {row.stages?.length > 0 && <TripCamping key={row.id + query.toString()} trip={row} byId={byId} query={query}
      sources={atlas.sources} linkTo={(id, fields) => {
        const next = new URLSearchParams(route.filters);
        for (const key of ["campGuests", "campNights", "campAges", "campFamily", "campSleep", "campFire"]) {
          if (fields.has(key)) next.set(key, fields.get(key));
          else next.delete(key);
        }
        for (const key of ["campDay", "campMinutes", "roofProof"]) next.delete(key);
        return urlFor("place", next, id);
      }} />}
    {campTrips.length > 0 && <section className="camp-trips">
      <h2>Поездки через этот кемпинг</h2>
      <p>Посмотрите план по дням и выберите «Взять за основу поездки», чтобы адаптировать его для семьи.</p>
      <ul>{campTrips.map(trip => <li key={trip.id}>
        <a href={urlFor("place", route.filters, trip.id)}>{trip.title}</a>
        <span>{durationLabel(trip.days)} · {trip.sleep.map(code => lodging[code]).join(" · ")}</span>
      </li>)}</ul>
    </section>}
    <NearbyLodging key={"lodging-" + row.id + query.toString()} camp={row} links={lodgingOptions} byId={byId}
      sources={atlas.sources} linkTo={id => urlFor("place", route.filters, id)} />
    {row.outings?.length > 0 && <CampOutings key={row.id + query.toString()} camp={row} byId={byId} query={query}
      sources={atlas.sources} linkTo={id => urlFor("place", route.filters, id)} create={useTemplate} />}
    {dossier?.stops.length > 0 && <NearbyControls key={row.id} row={row} />}
    <div className="detail-body">
      <section>
        <h2>Как спланировать</h2>
        <h3>{row.stageUnit === "stage" ? "План по этапам" : row.stages ? "План по дням" : "Маршрут"}</h3>
        <p>{row.plan}</p>
        {row.stages?.length > 0 && <ol className="stages">{row.stages.map(stage => <li key={stage.day}>
          <strong>{row.stageUnit === "stage" ? "Этап" : "День"} {stage.day} · {stage.title}</strong>
          <p>{stage.note}</p>
          <StageSupplies stage={stage} line={line} atlas={atlas} singleDay={row.stages.length === 1} />
          {Boolean(stage.stops.length || stage.sources?.length) && <div className="stage-links">
            {stage.stops.map(stop => <a key={stop} href={urlFor("place", route.filters, stop)}>{byId.get(stop)?.title}<ArrowRight size={13} /></a>)}
            {stage.sources?.map(id => <External key={id} href={atlas.sources[id].url}>{atlas.sources[id].title}</External>)}
          </div>}
        </li>)}</ol>}
        <h3>Ночёвка</h3>
        <p>{row.sleep.map(id => lodging[id]).join(" · ")}</p>
        <CampPitches record={row} sources={atlas.sources} query={query} />
        <DepartureEstimates record={row} sources={atlas.sources} date={query.get("date")} />
        <h3>Активности</h3>
        <div className="activity-links">{row.activities.map(id => <a key={id} href={urlFor("catalog", new URLSearchParams({ activity: id }))}><ActivityIcon activity={id} size={14} />{activities[id]}</a>)}</div>
        {dossier?.sections.map(section => <section className="dossier-section" key={section.title}>
          <h3>{section.title}</h3>
          <p>{section.text}</p>
          <div className="dossier-links">{section.sources.map(id => <External href={atlas.sources[id].url} key={id}>{atlas.sources[id].title}</External>)}</div>
        </section>)}
        <DossierMedia key={row.id} row={row} sources={atlas.sources} byId={byId} context={route.filters} />
        <RouteReports row={row} sources={atlas.sources} />
        {Boolean(dossier?.nearby?.length) && <section className="dossier-section">
          <h3>Что добавить к поездке</h3>
          <ul>{dossier.nearby.map(id => <li key={id}><a href={urlFor("place", route.filters, id)}>{byId.get(id).title}</a></li>)}</ul>
        </section>}
      </section>
      <aside>
        {Boolean(dossier?.contacts.length) && <DossierContacts contacts={dossier.contacts} sources={atlas.sources} />}
        <div className="sources-box">
          <h2>Источники и карта</h2>
          <p className="check-date">Сверено {new Intl.DateTimeFormat("ru-RU", { timeZone: "UTC" }).format(new Date(row.checked))}</p>
          <ul>
            {row.sources.map(id => atlas.sources[id]).map(source => <li key={source.id}>
              <External href={source.url}>{source.title}</External>
              <p>{sourceKinds[source.kind]} · {source.scope}</p>
            </li>)}
          </ul>
          <External className="map-link" href={mapsLink(row)}><MapPin size={19} aria-hidden="true" /> Открыть карту и отзывы</External>
        </div>
      </aside>
    </div>
    <section className="departure"><h2>Перед выездом</h2><p>{row.conditions}</p></section>
  </>;
}

function ReadPublisherPages({ pages }) {
  const [open, setOpen] = useState(false);
  if (!pages?.length) return null;
  return <details className="profile-copy-items publisher-read-pages" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Прочитанные страницы · {pages.length}</summary>
    {open && <ul>
      {pages.map(page => <li key={page.url}>
        <External href={page.url}>{page.title}</External>
        {page.published && <> · <time dateTime={page.published}>{page.published.split("-").reverse().join(".")}</time></>}
        {page.checked && <> · сверено <time dateTime={page.checked}>{page.checked.split("-").reverse().join(".")}</time></>}
      </li>)}
    </ul>}
  </details>;
}

function PostLibrary({ atlas, params, setQuery, cardsByAuthor }) {
  const [limit, setLimit] = useState(12);
  const library = useRef(null);
  const returnParams = new URLSearchParams(params);
  returnParams.set("from", "sources");
  returnParams.set("posts", "1");
  const { postIndex, profiles, overview, additionalPosts } = atlas.social;
  const items = useMemo(() => libraryPosts(atlas.social), [atlas.social]);
  const collection = Object.hasOwn(collections, params.get("collection")) ? params.get("collection") : "";
  const authors = useMemo(() => new Map(profiles.map(p => [p.url, p])), [profiles]);
  const places = useMemo(() => new Map(atlas.records.map(p => [p.id, p])), [atlas.records]);
  const descriptions = useMemo(() => new Map(items.map(item => {
    const source = atlas.sources[item.source];
    const names = item.places.map(id => places.get(id)).map(p => p.title + " " + p.native);
    const suggestion = places.get(item.inspiration?.id);
    return [item.url, fold([item.url, source?.title, source?.scope, ...names,
      atlas.sources[item.embedded?.publisher]?.title, atlas.sources[item.embedded?.publisher]?.url,
      item.inspiration?.note, suggestion?.title, suggestion?.native].join(" "))];
  })), [items, places, atlas.sources]);
  const topics = useMemo(() => Object.entries(postTopics).map(([id, title]) =>
    [id, title, items.filter(item => combinedTopics(item).includes(id)).length])
    .filter(([, , count]) => count).sort((a, b) => a[1].localeCompare(b[1], "ru")), [items]);
  const topic = topics.find(([id]) => id === params.get("topic"))?.[0] || "";
  const network = ["Instagram", "Facebook"].find(key => params.get("network") === key) || "";
  const search = params.get("author") || "";
  const directProfile = authors.has(search) ? search : "";
  const libraryAuthor = authors.get(directProfile);
  const authorCards = cardsByAuthor.get(directProfile);
  const isLibrary = params.has("posts");
  useEffect(() => {
    if (!isLibrary || document.activeElement?.tagName === "INPUT") return;
    const id = requestAnimationFrame(() => library.current?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(id);
  }, [isLibrary, directProfile]);
  const term = fold(search.trim());
  const place = params.get("place") || "";
  const locationTerm = fold(postQuery(place).trim());
  const textFilter = ["missing", "available", "unknown"].find(key => key === params.get("text")) || "";
  const linked = ["0", "1"].includes(params.get("linked")) ? params.get("linked") : "";
  const linkedItems = items.filter(item => item.places.length);
  const linkedCardCount = new Set(linkedItems.flatMap(item => item.places)).size;
  const format = Object.hasOwn(formatLabels, params.get("format")) ? params.get("format") : "";
  const hasFilters = Boolean(topic || search || network || linked || place || textFilter || format || collection);
  const filtered = items.filter(item => (!topic || combinedTopics(item).includes(topic))
    && (collection !== "credited" || !directProfile || item.access?.credited.includes(directProfile))
    && (!linked || Boolean(item.places.length) === (linked === "1"))
    && (!format || item.format === format)
    && (!textFilter || item.hasText === (textFilter === "unknown" ? null : textFilter === "available"))
    && (!collection || collections[collection][1](item))
    && (!network || item.platform === network)
    && (!locationTerm || descriptions.get(item.url).includes(locationTerm))
    && matchesAuthor(item, term, directProfile, authors));
  function change(key, value) {
    const next = new URLSearchParams(params);
    next.set("posts", "1");
    if (value) next.set(key, value);
    else if (key) next.delete(key);
    setLimit(12);
    setQuery(next);
  }
  return <details className="evidence-list post-library" ref={library} open={params.has("posts") || hasFilters || undefined}>
    <summary>Публикации Instagram и Facebook · {items.length}<ChevronDown size={18} /></summary>
    <p>В подборке Apify {postIndex.length} публикаций, ещё {additionalPosts.length} нашли по прямым ссылкам.
      {" "}У {linkedItems.length} публикаций есть ссылки на места и маршруты в атласе. Всего связано {linkedCardCount} карточек.</p>
    <p className="weekend-hint">По прямым ссылкам проверено {overview.publicAccess.posts} публикаций.
      {" "}Текст виден в {overview.publicAccess.texts}. Дата проверки и результат показаны у каждой ссылки.
      {" "}Темы определены по ключевым словам, место в маршрут добавляется после сверки.</p>
    {linked === "0" && <p className="weekend-hint">Здесь собраны посты без привязки к месту или маршруту, в том числе повторные публикации и анонсы без точного адреса.</p>}
    <div className="profile-filters">
      <label className="search-box"><Search size={18} aria-hidden="true" />
        <input aria-label="Автор публикации" type="search" placeholder="Название или адрес профиля"
          value={search} onChange={e => change("author", e.target.value)} /></label>
      <div className="profile-platform"><select aria-label="Соцсеть публикации" value={network} onChange={e => change("network", e.target.value)}>
        <option value="">Обе сети</option><option>Instagram</option><option>Facebook</option>
      </select></div>
      <div className="profile-platform"><select aria-label="Тема публикации" value={topic} onChange={e => change("topic", e.target.value)}>
        <option value="">Все темы</option>
        {topics.map(([id, name, count]) => <option key={id} value={id}>{name} ({count})</option>)}
      </select></div>
      <label className="search-box"><MapPin size={18} aria-hidden="true" />
        <input aria-label="Место или маршрут в публикации" type="search" placeholder="Место, маршрут или ссылка"
          value={place} onChange={e => change("place", postQuery(e.target.value))} /></label>
      <div className="profile-platform"><select aria-label="Формат публикации" value={format} onChange={e => change("format", e.target.value)}>
        <option value="">Все форматы</option>
        {Object.entries(formatLabels).map(([id, label]) => <option key={id} value={id}>
          {label} · {items.filter(item => item.format === id).length}
        </option>)}
      </select></div>
      <div className="profile-platform"><select aria-label="Подпись к публикации" value={textFilter} onChange={e => change("text", e.target.value)}>
        <option value="">Подпись в Apify</option>
        <option value="available">С текстом в Apify ({overview.apifyWithText})</option>
        <option value="missing">Без текста в Apify ({postIndex.length - overview.apifyWithText})</option>
        <option value="unknown">Нет данных Apify ({additionalPosts.length})</option>
      </select></div>
    </div>
    <p className="weekend-hint">Ищите по месту, описанию или ссылке. Темы взяты из подписей Apify и описаний других источников.
      {" "}В двух подборках может быть одна и та же ссылка. В общем списке она показана один раз.
      {textFilter === "missing" && " По ссылке на сайт автора можно проверить его программы. Содержание поста без подписи не подтверждено."}</p>
    <div className="post-scope">
      <div className="profile-platform">
        <select aria-label="Источник публикации" value={collection} onChange={e => change("collection", e.target.value)}>
          <option value="">Все источники</option>
          {Object.entries(collections).map(([id, [label, matches]]) =>
            <option key={id} value={id}>{label} ({items.filter(matches).length})</option>)}
        </select>
      </div>
      <div className="profile-platform">
        <select aria-label="Привязка к атласу" value={linked} onChange={e => change("linked", e.target.value)}>
          <option value="">Все связи</option>
          <option value="1">С карточкой ({linkedItems.length})</option>
          <option value="0">Без карточки ({items.length - linkedItems.length})</option>
        </select>
      </div>
      <span role="status">Найдено {filtered.length} из {items.length}</span>
      {filtered.length > 0 && <button type="button" onClick={() =>
        downloadFile("costa-rica-posts.csv", "text/csv;charset=utf-8", postCsv(filtered, atlas, window.location.href))}>
        Скачать выборку CSV</button>}
      {hasFilters && <button type="button" onClick={() => {
        setLimit(12);
        setQuery(new URLSearchParams({ posts: "1" }));
      }}>Сбросить</button>}
    </div>
    {!filtered.length && <p>Публикаций с таким сочетанием условий нет. Попробуйте убрать один фильтр.</p>}
    {authorCards?.length > 0 && <aside className="author-tours">
      <strong>{libraryAuthor.name}</strong>
      <p>Эти карточки используют <External href={atlas.sources[libraryAuthor.publisher.site].url}>сайт автора</External>. В отдельных постах место может быть не указано.</p>
      <PublisherCardLinks key={directProfile} cards={authorCards} context={returnParams} />
    </aside>}
    <ul className="post-results">
      {filtered.slice(0, limit).map(item => {
        const source = atlas.sources[item.source];
        const publisher = atlas.sources[item.embedded?.publisher];
        const sites = item.hasText && item.places.length ? [] : [...new Set(item.profiles.map(url =>
          atlas.sources[authors.get(url).publisher?.site]?.url).filter(Boolean))];
        return <li key={item.url}>
          <span>{item.platform} · {formatLabels[item.format]} · {provenance(item)}</span>
          <span>{item.published ? <time dateTime={item.published}>{checkedOn(item.published)}</time> : "Дата не указана"}
            {item.registryPublished && <> · в реестре {checkedOn(item.registryPublished)}</>}
            {item.directChecked && <> · ссылка сверена {checkedOn(item.directChecked)}</>}</span>
          <External href={item.url}>{source?.title || item.profiles.map(url => authors.get(url).name).join(" · ")}</External>
          {item.externalAuthor && <span><External href={item.externalAuthor.url}>@{item.externalAuthor.handle}</External>
            {" "}· автор сверен {checkedOn(item.externalAuthor.checked)}</span>}
          {publisher && <span><External href={publisher.url}>Где упомянуто · {publisher.title}</External>
            {" "}· ссылка на странице сверена {checkedOn(item.embedded.checked)}</span>}
          {item.coauthorOnly && <span>Совместная публикация</span>}
          {item.access && <span className="post-read">{checkedOn(item.access.checked)} · {accessLabel(item)}
            {item.access.credited.length > 0 && " · " + item.access.credited.map(url => authors.get(url).name).join(", ")}</span>}
          {combinedTopics(item).length > 0 && <span>{combinedTopics(item).map(id => postTopics[id]).join(" · ")}</span>}
          {item.hasText === false && <span>В выгрузке Apify нет подписи</span>}
          {item.hasText === null && <span>Вне выборки Apify{item.topics.length ? " · темы по описанию" : ""}</span>}
          {sites.map(url => <External key={url} href={url}>Сайт автора · {new URL(url).hostname.replace(/^www\./, "")}</External>)}
          {source && <p>{source.scope}</p>}
          {item.inspiration && <>
            <span><strong>Идея по теме</strong> · {item.inspiration.note}</span>
            <a href={urlFor("place", returnParams, item.inspiration.id)}>
              {places.get(item.inspiration.id).title} <ArrowRight size={14} aria-hidden="true" /></a>
          </>}
          {item.places.map(id => <a key={id} href={urlFor("place", returnParams, id)}>
            {places.get(id).title} <ArrowRight size={14} aria-hidden="true" /></a>)}
        </li>;
      })}
    </ul>
    {filtered.length > limit && <button className="button secondary" type="button"
      onClick={() => setLimit(value => value + 12)}>Ещё публикации</button>}
  </details>;
}

function PublisherCardLinks({ cards, coverage, context }) {
  const [opened, setOpened] = useState(false);
  if (!cards?.length) return null;
  const back = new URLSearchParams(context || { from: "sources" });
  if (coverage) back.set("coverage", coverage);
  return <details className="profile-copy-items publisher-cards" onToggle={e => setOpened(e.currentTarget.open)}>
    <summary>Карточки со ссылками на сайт · {cards.length}</summary>
    {opened && <ul>{cards.map(card => <li key={card.id}>
      <a href={urlFor("place", back, card.id)}>{card.title}</a>
    </li>)}</ul>}
  </details>;
}

function ClosedPlace({ place, atlas }) {
  const alternative = atlas.records.find(row => row.id === place.alternative);
  return <div className="closed-place">
    <AccessNotice notice={place} sources={atlas.sources} />
    <div className="closure-alternative">
      <span>Проверено {checkedOn(place.checked)}</span>
      {alternative && <a href={urlFor("place", new URLSearchParams(), alternative.id)}>{alternative.title} →</a>}
    </div>
  </div>;
}

function SourcesPage({ atlas, initialCoverage, params, setQuery }) {
  const [query, setProfileSearch] = useState("");
  const [platform, setPlatform] = useState("");
  const [coverage, setCoverage] = useState(initialCoverage);
  const { overview, publisherReview } = atlas.social;
  const cardsByAuthor = useMemo(() => publisherCards(atlas), [atlas]);
  const measurementDate = atlas.social.profiles[0]?.countChecked;
  const needle = fold(query.trim());
  const followerFormat = new Intl.NumberFormat("ru-RU");
  const browserCheckLabels = {
    "feed-visible": "Виден текст публикаций",
    "grid-visible": "Видна сетка публикаций",
    "profile-only": "Открыт профиль",
    "login-required": "Запрошен вход",
  };
  const profiles = atlas.social.profiles.filter(row =>
    (!platform || row.platform === platform) &&
    (coverage !== "posts" || row.posts > 0 || row.postLinks?.length) &&
    (coverage !== "missing" || row.posts === 0 && !row.postLinks?.length) &&
    (coverage !== "originals" || row.postLinks?.length) &&
    (coverage !== "multiple-originals" || row.postLinks?.length > 1) &&
    (coverage !== "archive" || row.publisher?.archive) &&
    (coverage !== "publisher-pages" || row.publisher?.coverage?.pages?.length) &&
    (coverage !== "publisher-cards" || cardsByAuthor.get(row.url)?.length) &&
    (coverage !== "copies" || row.copySample) &&
    (coverage !== "credited" || row.access.credited > 0) &&
    (coverage !== "unconfirmed" || row.access.credited === 0) &&
    (coverage !== "live" || row.liveCheck) &&
    (coverage !== "text-unconfirmed" || row.liveCheck && row.liveCheck.status !== "feed-visible") &&
    (coverage !== "live-pending" || !row.liveCheck) &&
    (coverage !== "apify" || row.apify?.status === "sample") &&
    (coverage !== "apify-blocked" || row.apify && row.apify.status !== "sample") &&
    (coverage !== "apify-pending" || !row.apify) &&
    fold([row.name, row.url, row.category, row.zone, row.platform, atlas.sources[row.publisher?.site]?.url].join(" ")).includes(needle)
  );
  const withPhotos = atlas.records.filter(row => row.dossier?.photos?.length || row.dossier?.stageCover).length;
  const withVideos = atlas.records.filter(row => row.dossier?.videos?.length).length;
  const withGalleries = atlas.records.filter(row => row.dossier?.galleries?.length).length;
  const withMaps = atlas.records.filter(row => row.dossier?.stops.length).length;
  const withRouteLines = atlas.records.filter(row => row.dossier?.line).length;
  const withExternalTracks = atlas.records.filter(row => row.dossier?.trackKind === "track").length;
  const withExternalMaps = atlas.records.filter(row => row.dossier?.trackKind === "map").length;
  const withReports = atlas.records.filter(row => row.reportSources?.length || row.posts?.length).length;
  const guideLanguages = { es: "На испанском", en: "На английском", "es-en": "На испанском и английском" };
  return <section className="sources-page">
    <h1>Источники</h1>
    <p className="page-lede">Проверки доступа, правила площадок и опыт путешественников.</p>
    {!!atlas.closedPlaces?.length && <details className="closure-list">
      <summary>Закрытые места и варианты поблизости · {atlas.closedPlaces.length}</summary>
      {atlas.closedPlaces.map(place => <ClosedPlace key={place.id} place={place} atlas={atlas} />)}
    </details>}
    <div className="source-summary">
      <article><strong>{overview.profiles || 0}</strong><span>профилей в реестре</span></article>
      <article><strong>{atlas.social.postIndex.length}</strong><span>публикаций в подборке Apify</span></article>
      <article><strong>{overview.apifyProfilesWithText}</strong><span>профилей с текстами публикаций в Apify</span></article>
      <article><strong>{Object.keys(atlas.sources).length}</strong><span>источников каталога</span></article>
    </div>
    <p>Через Apify запрошено профилей из рейтинга — {overview.apifyChecked}. Получены публикации из {overview.apifySamples}.
      {" "}Это выборка. Одни и те же материалы могут встречаться у соавторов, в браузере и в выгрузках.</p>
    <p>В отдельной ручной проверке открылись {overview.instagramOpenedPosts} публикаций из {overview.instagramWithOpenedPosts} профилей Instagram и {overview.facebookPosts} публикаций из {overview.facebookWithPosts} страниц Facebook. В {overview.placesWithPostLinks} карточках есть отдельный блок публикаций. Поиск ниже также учитывает ссылки из описаний и галерей.</p>
    <p><External href="https://github.com/Paldd/costa-rica-travel-atlas/blob/main/docs/API.md">Проверка доступов и методика</External>{" · "}
      <External href="https://github.com/Paldd/costa-rica-travel-atlas/actions/workflows/refresh.yml">Ежедневное чтение открытых архивов</External>{" · "}
      <External href="https://github.com/Paldd/costa-rica-travel-atlas/actions/workflows/public-post-review.yml">Проверка ссылок на посты</External></p>
    <PostLibrary atlas={atlas} params={params} setQuery={setQuery} cardsByAuthor={cardsByAuthor} />
    <details className="evidence-list" open={Boolean(initialCoverage) || undefined}>
      <summary>Рейтинг Instagram и Facebook <ChevronDown size={18} /></summary>
      <p>По {overview.instagramProfiles} профилей на каждой платформе с аудиторией свыше 1 000 подписчиков. Замер от <time dateTime={measurementDate}>{measurementDate?.split("-").reverse().join(".")}</time>.</p>
      <div className="access-summary">
        <strong>Подтвердили текст и автора у {overview.publicAccess.creditedProfiles} из {overview.profiles} профилей</strong>
        <p>На {checkedOn(overview.publicAccess.last)} проверено {overview.publicAccess.posts} известных ссылок.
          Учитываем видимую подпись и ссылку на автора или соавтора. Это выборка из открытых постов.
          Сохранённые тексты Apify и прошлые просмотры указаны отдельно.</p>
        <button type="button" className="button secondary" onClick={() =>
          downloadFile("costa-rica-profiles.csv", "text/csv;charset=utf-8", profileCsv(profiles, atlas.sources))}>
          Скачать профили · CSV ({profiles.length})</button>
      </div>
      {overview.browserChecks > 0 && <p>Результат открытия профиля в браузере отмечен у {overview.browserChecks} страниц. Текст авторских публикаций был виден у {overview.visibleBrowserFeeds} из них.</p>}
      {overview.instagramWithMultipleOpenedPosts > 0 && <p>У {overview.instagramWithMultipleOpenedPosts} профилей Instagram прочитано по несколько оригиналов. Период в строке профиля показывает крайние даты среди прочитанных публикаций с видимой датой.</p>}
      {overview.facebookWithCopies > 0 && <p>В открытых копиях лент изучено {overview.facebookCopiedPosts} публикаций для {overview.facebookWithCopies} профилей. Период выборки указан в строке профиля.</p>}
      {overview.publisherLinks > 0 && <p>У {overview.publisherLinks} профилей есть подтверждённый сайт. Для {overview.publisherArchiveLinks} профилей доступны ссылки на разделы статей, маршрутов или программ этого проекта.</p>}
      {publisherReview && <p>
        Уникальные страницы издателей, прочитанные за проход от{" "}
        <time dateTime={publisherReview.dayUtc}>{publisherReview.dayUtc.split("-").reverse().join(".")}</time> — {publisherReview.pagesRead}.
        {" "}Всего прочитанных страниц — {publisherReview.pagesReadToDate}.{" "}
        <External href={publisherReview.runUrl}>Отчёт обхода</External>
      </p>}
      <div className="profile-filters">
        <label className="search-box"><Search size={19} aria-hidden="true" /><span className="visually-hidden">Поиск соцпрофиля</span>
          <input type="search" value={query} placeholder="Профиль, сайт, регион или категория" onChange={event => setProfileSearch(event.target.value)} />
        </label>
        <div className="profile-platform">
          <select aria-label="Платформа" value={platform} onChange={event => setPlatform(event.target.value)}>
            <option value="">Обе платформы</option>
            <option>Instagram</option>
            <option>Facebook</option>
          </select>
        </div>
        <div className="profile-platform">
          <select aria-label="Материалы профиля" value={coverage} onChange={event => setCoverage(event.target.value)}>
            <option value="">Любое покрытие</option>
            <option value="apify">Apify · есть публикации ({overview.apifySamples})</option>
            <option value="apify-blocked">Apify · без результата ({overview.apifyChecked - overview.apifySamples})</option>
            <option value="apify-pending">Apify · ещё не запрашивали ({overview.profiles - overview.apifyChecked})</option>
            <option value="posts">Есть выборка постов</option>
            <option value="originals">Открыты прямые публикации</option>
            <option value="multiple-originals">Прочитано несколько оригиналов</option>
            <option value="missing">Без прямой выборки постов</option>
            <option value="copies">Есть прочитанные копии</option>
            <option value="archive">Есть архив сайта</option>
            <option value="publisher-pages">Есть прочитанные страницы сайта</option>
            <option value="publisher-cards">Есть карточки по сайту</option>
            <option value="credited">Текст и автор подтверждены ({overview.publicAccess.creditedProfiles})</option>
            <option value="unconfirmed">Нет подтверждения по ссылке ({overview.profiles - overview.publicAccess.creditedProfiles})</option>
            <option value="live">С отметкой проверки ленты</option>
            <option value="text-unconfirmed">Прошлый просмотр ленты без текста</option>
            <option value="live-pending">Без отметки проверки ленты</option>
          </select>
        </div>
      </div>
      <p className="profile-status" role="status">Профилей по запросу: {profiles.length}</p>
      <div className="profiles-list">
        {profiles.map(row => <div key={row.url}>
          <div className="profile-identity">
            <External href={row.url}>{row.name}</External>
            {row.apify?.count > 0 && <a href={urlFor("sources", new URLSearchParams({ posts: "1", author: row.url, network: row.platform, collection: "apify" }))}>Посты из выборки →</a>}
            {row.postLinks?.length > 0 && <a href={urlFor("sources", new URLSearchParams({ posts: "1", author: row.url }))}>Все найденные публикации →</a>}
            <span>{row.category} · {row.zone}</span>
          </div>
          <div className="profile-count">
            <span>{row.platform} · № {row.rank}</span>
            <External href={row.countSource}>{row.precision === "round" ? "≈ " : ""}{followerFormat.format(row.followers)} подписчиков</External>
          </div>
          <div className="profile-coverage">
            {row.access.checked > 0 && <span className="profile-proof">
              {checkedOn(row.access.lastCheck)} · Проверено ссылок {row.access.checked} из {row.access.indexed}.
              {" "}Виден текст у {row.access.texts}, с подтверждённым автором — {row.access.credited}.
              {" "}{row.access.credited > 0 && <a href={urlFor("sources", new URLSearchParams({
                posts: "1", author: row.url, network: row.platform, collection: "credited",
              }))}>Открыть подтверждённые</a>}
            </span>}
            {row.profileNote && <span className="profile-proof">{checkedOn(row.profileNote.checked)} · {row.profileNote.note}</span>}
            {row.apify && <span className="apify-sample">Apify · {checkedOn(row.apify.checked)} · {row.apify.status === "sample"
              ? <>в выборке {row.apify.count}, из них с текстом {row.apify.texts}. Период {checkedOn(row.apify.first)} — {checkedOn(row.apify.last)}</>
              : row.apify.status === "restricted" ? "доступ ограничен" : "нет публикаций в ответе"}</span>}
            <span>{row.posts > 0
              ? row.platform === "Instagram" ? `Подписей в выборке: ${row.posts}` : `Публикаций открыто: ${row.posts}`
              : row.about ? "Прочитано описание" : "Подтверждена карточка"}</span>
            {row.postLinks?.length > 1 && <span>Оригиналов прочитано {row.postLinks.length}{row.postPeriod && <> · <time dateTime={row.postPeriod.first}>{row.postPeriod.first.split("-").reverse().join(".")}</time>
              {row.postPeriod.first !== row.postPeriod.last && <>–<time dateTime={row.postPeriod.last}>{row.postPeriod.last.split("-").reverse().join(".")}</time></>}</>}</span>}
            {row.postLinks?.map(({ source, checked, published }) =>
              <External key={source} href={atlas.sources[source].url}>{atlas.sources[source].title} · {published ? "опубликовано " : "проверено "}<time dateTime={published || checked}>{(published || checked).split("-").reverse().join(".")}</time></External>)}
            {row.liveCheck && <span>{browserCheckLabels[row.liveCheck.status]} · <time dateTime={row.liveCheck.checked}>{row.liveCheck.checked.split("-").reverse().join(".")}</time>. {row.liveCheck.detail}</span>}
            {row.copySample && <External href={atlas.sources[row.copySample.source].url}>
              {row.copySample.count} публикаций в копии ленты · {row.copySample.first} — {row.copySample.last}
            </External>}
            {row.publisher && <External href={atlas.sources[row.publisher.site].url}>Сайт проекта</External>}
            {row.publisher?.archive && <External href={atlas.sources[row.publisher.archive].url}>Статьи и маршруты проекта</External>}
            {row.publisher?.coverage?.indexed != null && <span>В архиве прочитано {row.publisher.coverage.read} из {row.publisher.coverage.indexed} обнаруженных страниц</span>}
            {row.publisher?.coverage?.indexed === null && <span>Страницы из предыдущих обходов</span>}
          </div>
          <PublisherCardLinks cards={cardsByAuthor.get(row.url)} coverage={coverage} />
          <ReadPublisherPages pages={row.publisher?.coverage?.pages} />
          {row.copySample?.items?.length > 0 && <details className="profile-copy-items">
            <summary>Что было в просмотренных публикациях</summary>
            <ul>{row.copySample.items.map(({ published, summary, record }) =>
              <li key={published + summary}><time dateTime={published}>{published.split("-").reverse().join(".")}</time>{" · "}
                {summary}{record && <> <a href={urlFor("place", new URLSearchParams(), record)}>Карточка</a></>}
              </li>
            )}</ul>
          </details>}
        </div>)}
      </div>
    </details>
    {publisherReview?.nativeCandidates?.length > 0 && <details className="evidence-list">
      <summary>Публикации к сверке · {publisherReview.nativeCandidates.length} <ChevronDown size={18} /></summary>
      <p>Эти ссылки собраны на страницах издателей. После чтения прямого оригинала публикация может войти в реестр профиля.</p>
      <div className="source-directory">
        {publisherReview.nativeCandidates.map(({ url, platform, article, title, checked }) => <div key={url}>
          <External href={article}>{title}</External>
          <p><External href={url}>Открыть {platform}</External>{" · "}страница издателя проверена <time dateTime={checked}>{checked.split("-").reverse().join(".")}</time></p>
        </div>)}
      </div>
    </details>}
    {Object.keys(publisherReview?.guidePages || {}).length > 0 && <details className="evidence-list">
      <summary>Прочитанные страницы путеводителей <ChevronDown size={18} /></summary>
      <div className="source-directory">
        {Object.entries(publisherReview.guidePages).map(([source, pages]) => <div key={source}>
          <External href={atlas.sources[source].url}>{atlas.sources[source].title}</External>
          <ReadPublisherPages pages={pages} />
        </div>)}
      </div>
    </details>}
    {Boolean(atlas.guides?.length) && <details className="evidence-list" open>
      <summary>Путеводители на испанском и английском <ChevronDown size={18} /></summary>
      {Object.entries(guideLanguages).map(([language, label]) => <section key={language}>
        <h3>{label}</h3>
        <div className="source-directory">{atlas.guides.filter(guide => guide.language === language).map(guide => <div key={guide.url}>
          <External href={guide.url}>{guide.name}</External><p>{guide.focus}</p>
        </div>)}</div>
      </section>)}
    </details>}
    <details className="evidence-list"><summary>Парки, операторы и путеводители <ChevronDown size={18} /></summary>
      <div className="source-directory">{Object.values(atlas.sources).map(source => <div key={source.id}>
        <External href={source.url}>{source.title}</External><p>{source.scope}</p>
      </div>)}</div>
    </details>
    <details className="evidence-list"><summary>Фото, видео и отзывы <ChevronDown size={18} /></summary>
      <p>В {withPhotos} из {atlas.records.length} карточек показан снимок места или остановки с указанием автора. В {withVideos} есть ссылки на ролики о месте или маршруте.</p>
      <div className="dossier-links">
        <a href={urlFor("catalog", new URLSearchParams({ material: "photo-video" }))}><Camera size={15} aria-hidden="true" />Фото и видео</a>
        <a href={urlFor("catalog", new URLSearchParams({ material: "missing-photo" }))}>Без снимка в атласе · {atlas.records.length - withPhotos}</a>
        <a href={urlFor("catalog", new URLSearchParams({ material: "missing-video" }))}>Без прямого видео · {atlas.records.length - withVideos}</a>
      </div>
      <p>Точки с источниками координат есть в {withMaps} карточках. Линия маршрута есть в {withRouteLines}, внешний GPS-трек — в {withExternalTracks}, внешняя схема — в {withExternalMaps}.</p>
      {withGalleries > 0 && <p>Ссылки на фотографии авторов и операторов есть в {withGalleries} карточках.</p>}
      {withReports > 0 && <p>Отзывы, отчёты или прямые упоминания собраны в {withReports} карточках.</p>}
      <p><External href="https://github.com/Paldd/costa-rica-travel-atlas/blob/main/docs/MEDIA.md">Авторы, лицензии и иллюстрации</External></p>
    </details>
  </section>;
}

function CatalogPage({ atlas, route, setQuery, saved, toggle }) {
  const { page, filters: query } = route;
  const [limit, setLimit] = useState(12);
  const searchKey = query.toString() + page;
  useEffect(() => setLimit(12), [searchKey]);
  const map = query.get("view") === "map";
  const displayQuery = new URLSearchParams(query);
  displayQuery.delete("view");
  const active = displayQuery.size > 0;
  const weekend = weekendCriteria(query);
  const nextDriveLimit = weekend.driveMax && Object.keys(driveLimits).map(Number).find(limit => limit > weekend.driveMax);
  const needIndex = weekend.outing.active || Boolean(weekend.campTrip || weekend.lodgingMax);
  const outingIndex = useMemo(() => needIndex ? new Map(atlas.records.map(row => [row.id, row])) : null, [atlas, needIndex]);
  const context = new URLSearchParams(query);
  if (page !== "catalog") context.set("from", page);
  const detailContext = context.toString();
  const linkTo = useCallback(id => urlFor("place", new URLSearchParams(detailContext), id), [detailContext]);
  const nearby = useMemo(() => nearbySearch(atlas.records, query), [atlas, searchKey]);
  const records = useMemo(() => {
    const nearest = query.get("sort") === "drive";
    const travelTime = row => row.drive?.[weekend.origin]?.minutes ?? Infinity;
    const sorted = [...atlas.records].sort((a, b) => {
      if (nearest && travelTime(a) !== travelTime(b)) return travelTime(a) - travelTime(b);
      const aRank = prominent.includes(a.id) ? prominent.indexOf(a.id) : prominent.length;
      const bRank = prominent.includes(b.id) ? prominent.indexOf(b.id) : prominent.length;
      return aRank - bRank;
    });
    return visibleRecords(sorted, query, page, saved, nearby);
  }, [atlas, searchKey, saved, page, nearby]);
  const title = page === "expeditions" ? "Экспедиции" : page === "saved" ? "Сохранённое" : "Каталог маршрутов";
  const closures = page === "catalog" ? matchingClosures(atlas.closedPlaces, query.get("q") || "") : [];
  const compare = weekend.strictCamp && query.get("view") === "table";
  const roofWithFire = weekend.sleep === "roof" && weekend.fire === "private";
  const otherPitches = roofWithFire && !records.length ? [
    ["Палатка на крыше · кострище может быть общим", "campFire", "designated"],
    ["Палатка на крыше · огонь разрешён, место уточнить", "campFire", "permitted"],
    ["Наземная палатка · личное кострище", "campSleep", "tent"],
    ["Палатка на крыше · без фильтра по костру", "campFire", ""],
  ].map(([label, key, value]) => {
    const next = new URLSearchParams(query);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "campSleep") next.delete("roofProof");
    return { label, next, count: visibleRecords(atlas.records, next, page, saved).length };
  }).filter(option => option.count > 0) : [];
  function switchView(value) {
    const next = new URLSearchParams(query);
    if (value === "map" || value === "table") next.set("view", value);
    else next.delete("view");
    setQuery(next);
  }
  return <>
    {page === "catalog" ? <Hero /> : <div className="subpage-heading"><h1>{title}</h1></div>}
    <SearchFilters query={query} setQuery={setQuery} active={active} nearby={nearby} />
    <div className="catalog-heading">
      <div>
        {page === "catalog" && <h2>{title}</h2>}
        <p aria-live="polite">{records.length} {page === "expeditions" ? "в подборке" : "в каталоге"}</p>
      </div>
      <div className="view-toggle" aria-label="Вид каталога">
        <button type="button" aria-pressed={!map && !compare} onClick={() => switchView("list")}><List size={17} aria-hidden="true" /> Список</button>
        <button type="button" aria-pressed={map} onClick={() => switchView("map")}><MapIcon size={17} aria-hidden="true" /> Карта</button>
        {weekend.strictCamp && <button type="button" aria-pressed={compare} onClick={() => switchView("table")}>Таблица</button>}
      </div>
    </div>
    {closures.map(place => <ClosedPlace key={place.id} place={place} atlas={atlas} />)}
    {records.length === 0 && closures.length ? <div className="empty-actions">
      <button className="button secondary" type="button" onClick={() => {
        const next = new URLSearchParams(query);
        next.delete("q");
        setQuery(next);
      }}>Убрать название из поиска</button>
    </div> : records.length === 0 ? <div className="empty">
      <Compass size={28} aria-hidden="true" />
      <h3>{page === "saved" && saved.size === 0 ? "Добавьте маршрут в сохранённое" : "Маршруты не найдены"}</h3>
      {roofWithFire && <p className="weekend-hint">С такими фильтрами пока нет площадок, где подтверждены и крышная палатка, и личное кострище.</p>}
      <div className="empty-actions">
        {otherPitches.map(({ label, next, count }) => <button key={label} type="button"
          className="button secondary" onClick={() => setQuery(next)}>{label} ({count})</button>)}
        {nextDriveLimit && <button type="button" className="button secondary" onClick={() => {
          const next = new URLSearchParams(query);
          next.set("driveMax", nextDriveLimit);
          setQuery(next);
        }}>Поискать в пределах {nextDriveLimit === 60 ? "часа" : `${nextDriveLimit / 60} часов`}</button>}
        {active
          ? <button type="button" className="button primary" onClick={() => setQuery(new URLSearchParams())}>Сбросить фильтры</button>
          : <a href="#catalog" className="button primary">Открыть каталог</a>}
      </div>
    </div> : compare ? <Suspense fallback={<p role="status">Собираем площадки…</p>}>
      <PitchTable records={records} sources={atlas.sources} criteria={weekend} linkTo={linkTo} distances={nearby?.km} />
    </Suspense> : <>
      {map && <Suspense fallback={<p className="loading" role="status">Загружаем карту…</p>}>
        <AtlasMap records={records} lines={atlas.lines} sources={atlas.sources} linkTo={linkTo} nearby={nearby}
          focusArea={isAreaSearch(records, query)}
          current={query.get("region")} onSelect={region => {
            const next = new URLSearchParams(query);
            if (region && region !== query.get("region")) next.set("region", region);
            else next.delete("region");
            setQuery(next);
          }} />
      </Suspense>}
      <div className="cards">
        {records.slice(0, limit).map(row => <RouteCard key={row.id} row={row} lines={atlas.lines}
          context={context} saved={saved} toggle={toggle} outingIndex={outingIndex} weekend={weekend} kmAway={nearby?.km.get(row.id)} />)}
      </div>
      {records.length > limit && <div className="more-row">
        <button type="button" className="button secondary" onClick={() => setLimit(count => count + 18)}>Показать ещё</button>
        <span>Показано {limit} из {records.length}</span>
      </div>}
    </>}
  </>;
}

function App() {
  const [atlas, setAtlas] = useState(null);
  const [error, setError] = useState(false);
  const [route, setQuery] = useRoute();
  const [saved, setSaved] = useState(initialSaves);
  const [tripPlans, setTripPlans] = useState(initialTripPlans);
  const [storageError, setStorageError] = useState(false);
  const activePlan = tripPlans.trips.find(plan => plan.id === tripPlans.activeId);

  function updatePlans(change) {
    const result = saveTripPlans(tripPlans, current => change(resolveTripRoutes(current, atlas?.recordAliases)), !storageError);
    setTripPlans(result.plans);
    setStorageError(!result.stored);
  }

  function createTrip(template) {
    const plan = newTrip(template);
    updatePlans(current => selectNewTrip(current, plan));
    window.location.hash = "trips";
  }
  const main = useRef(null);
  useEffect(() => {
    fetch(asset("atlas.json"), { cache: "no-cache" }).then(response => {
      if (!response.ok) throw new Error("catalog");
      return response.json();
    }).then(data => {
      const aliases = data.recordAliases;
      setSaved(current => new Set([...current].map(id => resolveRecordId(id, aliases))));
      setTripPlans(current => resolveTripRoutes(current, aliases));
      setAtlas(data);
    }).catch(() => setError(true));
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (route.page === "place") main.current?.focus({ preventScroll: true });
  }, [route.page, route.id]);

  function toggle(id) {
    setSaved(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try { localStorage.setItem("cr-atlas-saved", JSON.stringify([...next])); } catch {}
      return next;
    });
  }
  const recordId = resolveRecordId(route.id, atlas?.recordAliases);
  const record = atlas?.records.find(row => row.id === recordId);
  useEffect(() => {
    document.title = record ? record.title + " · Атлас Коста-Рики" : "Атлас Коста-Рики";
  }, [record]);
  return <>
    <Header page={route.page} saved={saved.size} />
    <main className="wrap main" ref={main} tabIndex={-1} id="main-content">
      {error ? <div className="empty"><h1>Каталог не загрузился</h1><button type="button" className="button primary" onClick={() => location.reload()}>Повторить</button></div>
        : !atlas ? <p className="loading" role="status">Загружаем маршруты…</p>
        : route.page === "place" ? record ? <Detail key={record.id} row={record} atlas={atlas} route={route} saved={saved} toggle={toggle}
          activePlan={activePlan} addRoute={id => updatePlans(state => addRouteToTrip(state, id))} useTemplate={createTrip} />
          : <div className="empty"><h1>Карточка не найдена</h1><a className="button primary" href="#catalog">К каталогу</a></div>
        : route.page === "sources" ? <SourcesPage key={route.filters.get("coverage") || "all"} atlas={atlas} params={route.filters} setQuery={setQuery}
          initialCoverage={["apify", "apify-blocked", "apify-pending", "publisher-cards", "posts", "missing",
            "originals", "multiple-originals", "archive", "publisher-pages", "copies", "live", "text-unconfirmed",
            "live-pending", "credited", "unconfirmed"].find(id => id === route.filters.get("coverage")) || ""} />
        : route.page === "trips" ? <Suspense fallback={<p className="loading" role="status">Загружаем поездки…</p>}>
          <TripPlanner atlas={atlas} plans={tripPlans} storageError={storageError} linkTo={placeInPlanner}
            renderPhoto={photo => <RoutePhoto photo={photo} className="stop-photo" loading="lazy" />}
            create={createTrip} select={id => updatePlans(state => ({ ...state, activeId: id }))}
            remove={id => updatePlans(state => {
              const trips = state.trips.filter(trip => trip.id !== id);
              return { trips, activeId: id === state.activeId ? trips[0]?.id || "" : state.activeId };
            })}
            edit={(id, change) => updatePlans(state => editTrip(state, id, change))} />
        </Suspense>
        : <CatalogPage atlas={atlas} route={route} setQuery={setQuery} saved={saved} toggle={toggle} />}
    </main>
    <footer className="wrap">
      <a className="brand" href="#catalog"><Mountain aria-hidden="true" />Атлас Коста-Рики</a>
      <div><a href="#sources">Источники</a><External href="https://github.com/Paldd/costa-rica-travel-atlas">Проект на GitHub</External></div>
    </footer>
  </>;
}

createRoot(document.getElementById("root")).render(<App />);
