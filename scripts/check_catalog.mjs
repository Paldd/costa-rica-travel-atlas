import { combinedTopics, accessLabel, profileCsv, collections, libraryPosts, matchesAuthor, postCsv, postQuery } from "../src/postLibrary.js";
import { pitchCsv, pitchRows } from "../src/pitchTable.js";
import { campApproaches, tripCampCsv, tripPitchRows } from "../src/tripCamping.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  accessModes, activities, audiences, countries, difficulty, kinds, lodging, mapsLink, publisherCards, regions, resolveRecordId, sourceKinds, visibleRecords,
} from "../src/catalog.js";
import { createGpx } from "../src/gpx.js";
import { roadPlan, stageLine } from "../src/roadServices.js";
import { distanceKm, matchingClosures, nearbySearch, postTopics } from "../src/catalog.js";
import { resolveTripRoutes, tripNavigation } from "../src/tripPlans.js";
import { familyEstimate, familyParty, followingDay, matchingCampTrips, matchingLodging, matchingOutings, matchesWeekend, outingCriteria, pitchEstimate, pitchWhatsApp, scheduleLabel, upcomingFriday, weekendCriteria } from "../src/weekend.js";

const atlas = JSON.parse(readFileSync(new URL("../public/atlas.json", import.meta.url)));
const records = atlas.records;
const known = new Set(records.map(row => row.id));
assert.equal(known.size, records.length);
for (const [previous, canonical] of Object.entries(atlas.recordAliases)) {
  assert.match(previous, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert(!known.has(previous) && known.has(canonical), previous);
}
const oldIrazu = "ira-tur-ebike-aquiares";
const irazu = "irazu-la-central-aquiares-emtb";
assert.equal(resolveRecordId(oldIrazu, atlas.recordAliases), irazu);
const savedPlan = { activeId: "trip", trips: [{ id: "trip", sourceId: oldIrazu, days: [{
  note: "Original plan", entries: [{ key: "ride", recordId: oldIrazu, visited: true }],
}] }] };
const [resolvedPlan] = resolveTripRoutes(savedPlan, atlas.recordAliases).trips;
assert.equal(resolvedPlan.sourceId, irazu);
assert.deepEqual(resolvedPlan.days[0].entries, [{ key: "ride", recordId: irazu, visited: true }]);
assert.equal(new Set(records.map(row => row.region)).size, Object.keys(regions).length);
for (const source of Object.values(atlas.sources)) {
  assert.equal(new URL(source.url).protocol, "https:", source.id);
  assert(source.scope && source.title && source.kind in sourceKinds, source.id);
}
assert.equal(new Set(atlas.guides.map(guide => guide.url)).size, atlas.guides.length);
for (const guide of atlas.guides) {
  assert.equal(new URL(guide.url).protocol, "https:", guide.name);
  assert(["es", "en", "es-en"].includes(guide.language) && guide.focus && guide.name);
}
for (const [id, line] of Object.entries(atlas.lines)) {
  assert(line.note && line.source in atlas.sources, id);
  if (line.stages) {
    assert(!line.coords && line.stages.length > 1 && new Set(line.stages).size === line.stages.length, id);
    for (const key of line.stages) {
      const stage = atlas.lines[key];
      assert(stage?.coords && stage.title && stage.points?.length >= 2 && stage.stageSource in atlas.sources, `${id}: ${key}`);
    }
    continue;
  }
  assert(line.coords.length > 1, id);
  assert(line.coords.every(([lat, lon]) => lat >= 5 && lat <= 15.1 && lon >= -88 && lon <= -77), id);
}
for (const row of records) {
  assert.match(row.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert(row.title && row.summary && row.plan && row.conditions && row.native, row.id);
  assert(row.kind in kinds && row.level in difficulty && row.region in regions, row.id);
  if (row.activities.includes("border")) {
    assert(row.countries?.includes("cr") && row.countries.length > 1, row.id);
  }
  assert((row.countries || ["cr"]).every(country => country in countries), row.id);
  assert(Number.isFinite(row.days) && row.days > 0, row.id);
  assert(row.distance === null || Number.isFinite(row.distance) && row.distance > 0, row.id);
  assert.match(row.checked, /^\d{4}-\d{2}-\d{2}$/);
  assert(row.sources.length > 0 && row.sources.every(id => id in atlas.sources), row.id);
  for (const [items, choices] of [[row.activities, activities], [row.audience, audiences], [row.access, accessModes], [row.sleep, lodging]]) {
    assert(items.length > 0 && items.every(item => item in choices), `${row.id}: ${items}`);
  }
  assert((row.stages || []).every((s, i) => s.day === i + 1 && s.title && s.note && s.stops.every(id => known.has(id))), row.id);
  assert((row.stages || []).every(s => (s.sources || []).every(id => id in atlas.sources)), row.id);
  assert(row.dossier?.stops?.length > 0, row.id + ": map points");
  assert(row.dossier.photos?.length || row.dossier.stageCover || row.dossier.galleries?.length, row.id + ": photo or gallery");
  if (row.dossier) {
    const { stops, track, line, sections, contacts, nearby = [] } = row.dossier;
    assert(stops.every(stop => stop.name && stop.role && stop.source in atlas.sources && stop.coords.every(Number.isFinite)), row.id);
    assert(stops.every(stop => !stop.activity || stop.activity in activities), row.id);
    const stageIds = new Set((row.stages || []).flatMap(stage => stage.stops));
    const mediaStops = row.dossier.mediaStops || [];
    assert.equal(new Set(mediaStops).size, mediaStops.length, row.id);
    for (const id of mediaStops) {
      const place = records.find(record => record.id === id);
      const media = place?.dossier;
      assert(id !== row.id && (media?.photos?.length || media?.galleries?.length || media?.videos?.length || media?.videoCollections?.length), id);
      assert(stageIds.has(id) || nearby.includes(id) && stops.some(stop => stop.point === media.stops[0]?.point), row.id);
    }
    for (const stop of stops.filter(stop => stop.photo)) {
      assert.equal(stop.photo.point, stop.point, row.id);
      assert(stop.photo.file && stop.photo.author && stop.photo.original && stop.photo.licenseUrl, row.id);
    }
    if (row.dossier.stageCover) {
      const { record, point, file, caption } = row.dossier.stageCover;
      assert(caption.startsWith("Остановка · "), row.id);
      if (record) {
        assert(mediaStops.includes(record), row.id);
        assert(records.find(place => place.id === record).dossier.photos.some(photo => photo.file === file), row.id);
      } else {
        assert(stops.some(stop => stop.point === point && stop.photo?.file === file), row.id);
      }
    }
    assert(!track || track in atlas.sources, row.id);
    assert(!line || line in atlas.lines && stops.length > 1, row.id);
    for (const stage of atlas.lines[line]?.stages || []) {
      assert(atlas.lines[stage].points.every(point => stops.some(stop => stop.point === point)), `${row.id}: ${stage}`);
    }
    assert(sections.length > 0 && sections.every(section => section.title && section.text && section.sources.length && section.sources.every(id => id in atlas.sources)), row.id);
    assert(contacts.every(contact => contact.name && contact.note && contact.source in atlas.sources), row.id);
    assert(contacts.every(contact => [contact.url, contact.whatsapp].every(link => !link || new URL(link).protocol === "https:")), row.id);
    assert(nearby.every(id => id !== row.id && known.has(id)), row.id);
    assert(new Set([...row.sources, ...sections.flatMap(section => section.sources)]).size >= 2, row.id);
  }
  if (row.stages?.length > 0) assert.equal(row.stages.length, row.days, row.id);
}

const find = (query, view = "catalog", saves = new Set()) => visibleRecords(records, new URLSearchParams(query), view, saves);
const picoLoopId = "bebedero-ventolera-pico-blanco-16";
const picoShape = { activity: "hiking", driveMax: 60, kmMin: 15, kmMax: 20, shape: "loop" };
assert(find({ ...picoShape, gainMin: 782, gainMax: 782 }).some(row => row.id === picoLoopId));
assert(!find({ ...picoShape, gainMax: 781 }).some(row => row.id === picoLoopId));
assert(!find({ ...picoShape, shape: "oneway" }).some(row => row.id === picoLoopId));
assert(find({ gainMin: 0 }).every(row => Number.isFinite(row.dossier.profile?.gain)));
assert(find({ gainMax: 900 }).every(row => row.dossier.profile?.gain <= 900));
assert.equal(find({ gainMin: 1000, gainMax: 900 }).length, 0);
assert.equal(find({ gainMin: "bad", gainMax: -1 }).length, records.length);
assert(find({ ...picoShape, shape: "return", gainMax: 648 }).some(row => row.id === "heredia-dantas-monte-17"));
assert(find({ activity: "ebike", shape: "loop", kmMin: 30, kmMax: 32, driveMax: 60 })
  .some(row => row.id === "brasil-mora-eolicas-bebedero-emtb-31"));
assert(find({ activity: "ebike", gainMin: 1800 }).some(row => row.id === "santa-ana-eolicas-corralar-emtb-28"));
assert(find({ country: "ni", region: "leon", activity: "sandboarding", transport: "noCar" })
  .some(row => row.id === "liberia-leon-cerro-negro-4"));
const escazuTracks = atlas.lines["escazu-network-municipal"];
assert(escazuTracks.network && escazuTracks.stages.length === 18);
assert(escazuTracks.stages.every(id => atlas.lines[id].points.length === 2));
const arenalChoices = atlas.lines["arenal-monteverde-road-options"];
assert(arenalChoices.alternatives && arenalChoices.stages.length === 2);
for (const id of arenalChoices.stages) {
  assert.equal(atlas.lines[id].points[0], "fortuna-park");
  assert.equal(atlas.lines[id].points.at(-1), "st-elena");
}
const arenalToForest = records.find(row => row.id === "lindora-castillo-rio-chiquito-3");
assert.deepEqual(arenalToForest.stages.map(item => item.segments.length), [2, 2, 1]);
assert.equal(arenalToForest.distance, 356.9);
const alpineLoop = "lindora-grecia-miramar-monteverde-roof-5";
const baseQuery = { near: alpineLoop, point: "santamaria-night-park", radius: "5" };
const nearMonteverde = nearbySearch(records, new URLSearchParams(baseQuery));
assert.equal(distanceKm([10, -84], [10, -84]), 0);
assert(Math.abs(distanceKm([10, -84], [11, -84]) - 111.195) < 0.01);
const inRadius = find(baseQuery);
assert(inRadius.length && inRadius.every((row, i) => row.id !== alpineLoop && nearMonteverde.km.get(row.id) <= 5 &&
  (!i || nearMonteverde.km.get(inRadius[i - 1].id) <= nearMonteverde.km.get(row.id))));
assert(find({ ...baseQuery, campSleep: "roof" }).some(row => row.id === "monteverde-santamaria-night-rooftent"));
assert(find({ ...baseQuery, activity: "ebike" }).some(row => row.id === "monteverde-ebike-cloud-forest"));
assert.equal(find({ ...baseQuery, activity: "wakeboard" }).length, 0);
assert.equal(nearbySearch(records, new URLSearchParams({ near: "unknown" })), null);
assert.equal(nearbySearch(records, new URLSearchParams({ ...baseQuery, radius: "-1" })).radius, 10);
assert.equal(atlas.lines[nearMonteverde.base.dossier.line].stages.length, 5);
for (const activity of ["wakeboard", "wakesurf", "tow-tube", "water-ski"]) {
  assert(find({ activity }).some(row => row.id === "arenal-volcano-wake"));
}
assert.equal(records.find(row => row.id === "sabana-oka").dossier.track, "oka-dubondi-21");
const roofAndFire = weekendCriteria(new URLSearchParams({ campSleep: "roof", campFire: "private" }));
const roofEvidence = { kind: "guide" };
const separatePitches = [
  { sleep: ["tent"], fire: "private" },
  { sleep: ["roof"], fire: "designated", roofEvidence },
];
assert(!matchesWeekend({ activities: ["campfire", "rooftent"] }, roofAndFire));
assert(!matchesWeekend({ campsite: { pitches: separatePitches } }, roofAndFire));
assert(matchesWeekend({ campsite: { pitches: [{ sleep: ["roof"], fire: "private", roofEvidence }] } }, roofAndFire));
assert(!matchesWeekend({ campsite: { pitches: [{ sleep: ["roof"], fire: "private" }] } }, roofAndFire));
assert(!matchesWeekend({ campsite: { pitches: [{ sleep: ["roof"], fire: "private", roofEvidence: { kind: "vehicle" } }] } }, roofAndFire));
assert(find({ campSleep: "tent", campFire: "private", driveMax: "60" }).some(row => row.id === "atenas-prados-private-fire"));
assert(!find({ campSleep: "roof", campFire: "private" }).some(row => row.id === "atenas-prados-private-fire"));
const roofOptions = find({ campSleep: "roof" });
const groupOnly = { campSleep: "tent", campPrivacy: "private", campFire: "group" };
const groupPlace = "camp-finca-rio-chachaguita";
assert(find({ ...groupOnly, campGuests: "10" }).some(row => row.id === groupPlace));
assert(!find({ ...groupOnly, campGuests: "9" }).some(row => row.id === groupPlace));
assert(!find({ ...groupOnly, campFire: "private" }).some(row => row.id === groupPlace));
assert(!find({ ...groupOnly, campSleep: "roof" }).some(row => row.id === groupPlace));
assert(find({ ...groupOnly, campFire: "allowed" }).some(row => row.id === groupPlace));
assert(find({ campGuests: "2", campPrivacy: "private" }).some(row => row.id === "camp-rancho-la-familia"));
assert(!find({ campGuests: "3" }).some(row => row.id === "camp-finca-los-segura"));
assert(find({ campGuests: "4" }).some(row => row.id === "camp-finca-los-segura"));
for (const input of ["-1", "0", "1.5", "NaN", ""]) {
  assert.equal(weekendCriteria(new URLSearchParams({ campGuests: input })).strictCamp, false);
}
const groupPitches = pitchRows(find(groupOnly), weekendCriteria(new URLSearchParams(groupOnly)), atlas.sources);
const groupCsv = pitchCsv(groupPitches, "lindora", "https://example.org/atlas/");
assert(groupCsv.includes("Минимум гостей для брони"));
assert(groupCsv.split("\r\n").some(line => line.includes(groupPlace) && line.endsWith(',"10",""')));
assert(find({ ...picoShape, gainMin: 1100 }).some(row => row.id === "berlin-tinajita-loop-18"));
assert(find({ activity: "offroad", shape: "oneway", kmMin: 30 }).some(row => row.id === "atenas-zopilota-tinajitas-4x4-30"));
assert(find({ activity: "climbing", kind: "place" }).some(row => row.id === "camp-escalada-cachi-aventura-cachi"));
for (const id of ["lindora-poas-san-vicente-sarapiqui-roof-4", "lindora-ranoyoca-el-iral-2",
  "lindora-vientos-emtb-2", "lindora-berlin-ejad-musas-2", "lindora-ujarras-cachi-camp-2"]) {
  const trip = records.find(row => row.id === id);
  const line = atlas.lines[trip.dossier.line];
  const gpx = createGpx(trip.title, [{ title: trip.title, stops: trip.dossier.stops, line }], atlas);
  assert.equal((gpx.match(/<trkseg>/g) || []).length, trip.days, id);
  assert.equal((gpx.match(/<wpt /g) || []).length, trip.dossier.stops.length, id);
  assert(trip.stages.every(day => day.stops.length && day.segments.length), id);
}
const hosted = find({ roofProof: "host" });
const guided = find({ campSleep: "roof", roofProof: "guide" });
const vehicle = find({ campSleep: "roof", roofProof: "vehicle" });
assert(hosted.some(row => row.id === "monteverde-aquarius-rooftent"));
assert(guided.some(row => row.id === "poas-caprina-roof-camp"));
assert(vehicle.some(row => row.id === "barva-adventure-4x4-camp"));
assert(!roofOptions.some(row => vehicle.includes(row)));
assert.deepEqual(new Set(roofOptions), new Set([...hosted, ...guided]));
assert(!find({ campSleep: "roof", campFire: "unknown" }).some(row => row.id === "poas-caprina-roof-camp"));
assert(find({ campSleep: "tent", campFire: "designated" }).some(row => row.id === "barva-adventure-4x4-camp"));
assert(roofOptions.some(row => row.id === "monteverde-aquarius-rooftent"));
assert(!roofOptions.some(row => row.id === "lucha-camping"));
const designated = find({ campSleep: "roof", campFire: "designated" });
for (const id of ["retos-irazu", "pochotel-sitio-mata-camp", "natural-camping-arenal-volcano", "el-castillo-fogata-camp"]) {
  assert(designated.some(row => row.id === id && row.drive?.lindora && row.sleep.includes("roof")), id);
  assert(!find({ campSleep: "roof", campFire: "private" }).some(row => row.id === id));
}
assert(!roofOptions.some(row => ["la-presa-rio-cuarto-camp", "arenal-eco-camp"].includes(row.id)));
assert(!records.find(row => row.id === "la-presa-rio-cuarto-camp").campsite.pitches[0].price);
for (const id of ["aserri-dragon-legua-loop-16", "aserri-dragon-camacho-uruca-19"]) {
  const trail = find({ kmMin: "15", kmMax: "20", activity: "hiking" }).find(row => row.id === id);
  assert(trail?.dossier.accessNotice && trail.dossier.track && !trail.dossier.line && !trail.dossier.connectStops);
}
assert(designated.some(row => row.id === "babsita-roof-estrella" && row.activities.includes("campfire")));
assert(!designated.some(row => row.id === "junquillal"));
assert(find({ campSleep: "roof", campFire: "prohibited" }).some(row => row.id === "junquillal"));
const wantsCampfire = weekendCriteria(new URLSearchParams({ campSleep: "roof", campFire: "allowed" }));
for (const fire of ["permitted", "group", "shared", "designated", "private", "prohibited", "unknown"]) {
  assert.equal(matchesWeekend({ campsite: { pitches: [{ sleep: ["roof"], fire, roofEvidence }] } }, wantsCampfire),
    !["unknown", "prohibited"].includes(fire), fire);
}
assert(!matchesWeekend({ campsite: { pitches: [
  { sleep: ["roof"], fire: "unknown", roofEvidence }, { sleep: ["tent"], fire: "private" },
] } }, wantsCampfire));
const permittedCamps = find({ campSleep: "roof", campFire: "allowed", driveMax: "120" });
assert(permittedCamps.some(row => row.id === "poas-caprina-roof-camp" && row.drive.lindora.point === "poas-caprina-calle-tigre-road"));
assert(permittedCamps.some(row => row.id === "san-vicente-pura-calma-roof"));
assert(!permittedCamps.some(row => row.id === "junquillal"));
assert(!designated.some(row => row.id === "playa-grande-piratas-roof"));
assert(find({ campSleep: "roof", amenity: "kitchen", campFire: "allowed" }).some(row => row.id === "playa-grande-piratas-roof"));
assert(!find({ campSleep: "roof", amenity: "toilet" }).some(row => row.id === "osa-chirincoca-boat-camp"));
assert(find({ campSleep: "roof", campPriceMax: 5000 }).some(row => row.id === "punta-uva-arrecife-roof"));
assert(!find({ campSleep: "roof", campPriceMax: 5000 }).some(row => row.id === "playa-grande-piratas-roof"));
const campRows = pitchRows(permittedCamps, wantsCampfire, atlas.sources);
assert(campRows.every(({ pitch, stop, drive, pin }) => pitch.sleep.includes("roof") && stop.point === drive.point && pin));
assert(campRows.some(row => row.fire.includes("место уточнить")));
const csvTable = pitchCsv(campRows, "lindora", "https://example.org/atlas/#catalog?q=hidden");
assert(campRows.every(row => row.roofProof && row.roofRef?.url && csvTable.includes(row.roofRef.url)));
assert(csvTable.startsWith("\uFEFF"));
assert.equal(csvTable.trim().split("\r\n").length, campRows.length + 1);
assert(!csvTable.includes("hidden"));
assert(csvTable.includes("https://example.org/atlas/#place/poas-caprina-roof-camp"));
const mockPitch = { ...campRows[0], contacts: [{ name: '=SUM(1,2) "test"' }] };
assert(pitchCsv([mockPitch], "lindora", "https://example.org/").includes(`"'=SUM(1,2) ""test"""`));
for (const [id, days] of [
  ["lindora-caprina-alsacia-roof-2", 2], ["lindora-pura-calma-pozo-verde-2", 2],
  ["lindora-manantiales-tinamu-roof-3", 3], ["lindora-posada-savegre-ocean-3", 3],
  ["lindora-sarapiqui-arrecife-ebike-5", 5],
  ["lindora-curubande-roof-colorado-3", 3], ["lindora-garza-roof-guiones-3", 3],
]) {
  const item = records.find(record => record.id === id);
  const line = atlas.lines[item.dossier.line];
  assert.equal(item.stages.length, days);
  assert.deepEqual(item.stages.flatMap(s => s.segments), line.stages);
  const gpx = createGpx(item.title, [{ title: item.title, stops: item.dossier.stops, line }], atlas);
  assert.equal((gpx.match(/<trk>/g) || []).length, days, id);
  assert.equal((gpx.match(/<wpt /g) || []).length, item.dossier.stops.length, id);
}
assert(!find({ date: "2026-12-24" }).some(item => item.id === "sabana-villa-dos-pinos-2026"));
assert(find({ date: "2026-12-25" }).some(item => item.id === "sabana-villa-dos-pinos-2026"));
assert(!find({ date: "2026-12-25" }).some(item => item.id === "san-jose-museo-jade"));
const chepe = records.find(row => row.id === "san-jose-chepe-escalante-walk");
const fair = records.find(row => row.id === "sj-fiesta-del-rayon-dec-2026");
const saturday = { date: "2026-12-12", scheduled: "1" };
const sunday = { date: "2026-12-13", scheduled: "1" };
assert(find(saturday).includes(fair) && find(sunday).includes(fair));
assert(!find({ ...sunday, date: "2026-12-14" }).includes(fair));
assert(find(saturday).some(row => row.id === "san-jose-madc-cenac"));
assert(!find(sunday).some(row => row.id === "san-jose-madc-cenac"));
assert(!find(saturday).includes(chepe) && find({ date: saturday.date }).includes(chepe));
assert(find({ scheduled: "1" }).includes(chepe));
assert(find({ date: "2026-99-99", scheduled: "1" }).includes(chepe));
assert(!find({ date: "2026-12-24", scheduled: "1" }).some(row => row.id === "sabana-villa-dos-pinos-2026"));
assert.equal(chepe.dossier.stops.length, 6);
assert.match(scheduleLabel(fair, null, new Date("2026-12-14T05:59:59Z")), /12.12.2026 – 13.12.2026/);
assert.match(scheduleLabel(fair, null, new Date("2026-12-14T06:00:00Z")), /завершилось/);
assert.match(scheduleLabel(fair, "2026-12-14", new Date("2026-12-10T18:00:00Z")), /события нет/);
const overland = find({ kind: "trip", sleep: "roof", detail: "line" });
assert(overland.some(row => row.id === "lindora-curubande-roof-colorado-3"));
assert(overland.some(row => row.id === "lindora-garza-roof-guiones-3"));
assert(overland.every(row => row.stages?.length && row.dossier.line && row.sleep.includes("roof")));
const decemberTrip = records.find(row => row.id === "camino-guapinol-villanueva-36");
assert(find({ date: "2026-12-19" }).includes(decemberTrip));
assert(!find({ date: "2026-12-20" }).includes(decemberTrip));
assert(find({ date: "2026-12-12" }).some(row => row.id === "camino-atirro-victoria-12"));
assert.match(scheduleLabel(decemberTrip, null, new Date("2026-12-20T01:00:00Z")), /Старт · 19.12.2026/);
assert.match(scheduleLabel(decemberTrip, null, new Date("2026-12-20T06:00:00Z")), /Прошедший выезд/);
for (const [id, stops, tracks] of [["lindora-aquarius-monteverde-emtb-3", 5, 4], [decemberTrip.id, 3, 0]]) {
  const row = records.find(item => item.id === id);
  const file = createGpx(row.title, [{ title: row.title, line: atlas.lines[row.dossier.line], stops: row.dossier.stops }], atlas);
  assert.equal((file.match(/<wpt /g) || []).length, stops, id);
  assert.equal((file.match(/<trk>/g) || []).length, tracks, id);
}
const friday = weekendCriteria(new URLSearchParams({ kmMin: "15", kmMax: "20", date: "2026-12-11" }));
assert.equal(upcomingFriday(new Date("2026-12-12T03:00:00Z")), "2026-12-11");
assert(matchesWeekend({ distance: 15, schedule: { weekdays: [5] } }, friday));
assert(matchesWeekend({ distance: 20 }, friday));
assert(!matchesWeekend({ distance: 20.01 }, friday));
assert(!matchesWeekend({ distance: 18, schedule: { weekdays: [6, 7] } }, friday));
assert(find({ activity: "hiking", kmMin: "15", kmMax: "20", driveMax: "60" })
  .some(row => row.id === "escazu-bebedero-palmichal-guided-20"));
{
  const holiday = date => find({ date, scheduled: "1" })
    .some(row => row.id === "dota-sitios-ticos-holiday-26");
  for (const [date, expected] of [["2026-12-25", true], ["2026-12-27", false],
    ["2027-01-01", false], ["2027-01-03", true], ["2027-01-08", false]]) {
    assert.equal(holiday(date), expected, date);
  }
  const forest = "braulio-barva-forest-camp";
  const overnight = find({ campSleep: "tent", driveMax: "120" }).find(row => row.id === forest);
  assert(overnight && overnight.campsite.pitches[0].fire === "unknown");
  assert.equal(overnight.campsite.pitches[0].price.vehicleFee, 2800);
  assert(!find({ campSleep: "roof" }).some(row => row.id === forest));
  assert(!find({ campSleep: "roof" }).some(row => row.id === "atirro-quijote-camp"));
  assert(find({ activity: "hiking", kmMin: "15", kmMax: "20" })
    .some(row => row.id === "zapaton-las-gemelas-16"));
  // The reserve's ticket FAQ marks this spur closed. Keep the visitor centre.
  for (const id of ["montana-sagrada-pozo-verde-65", "lindora-pura-calma-pozo-verde-2", "ciudad-quesada-without-car-4"]) {
    const row = records.find(place => place.id === id);
    const points = row.dossier.stops.map(stop => stop.point);
    assert(points.includes("montana-sagrada-visitor-center"));
    assert(!points.includes("montana-sagrada-pozo-verde-lake"));
    assert(!row.activities.includes("lake"));
  }
}
const museumEvent = date => find({ date, q: "Mágica Navidad", kind: "event" })
  .some(row => row.id === "san-jose-museo-ninos-navidad-2026");
assert(museumEvent("2026-12-02"));
assert(museumEvent("2027-01-03"));
assert(!museumEvent("2026-12-01"));
assert(!museumEvent("2027-01-05"));
assert(!museumEvent("2026-12-25"));
assert(!museumEvent("2027-01-01"));
const combined = find([["activity", "rooftent"], ["activity", "kayak"]]);
assert(combined.some(row => row.id === "miramar-punta-morales-roof-2"));
assert(combined.length < find({ activity: "rooftent" }).length);
assert(combined.every(row => row.activities.includes("rooftent") && row.activities.includes("kayak")));
const canoes = find({ activity: "canoe" });
assert(canoes.some(row => row.id === "penshurt-aviarios-buttercup-canoe" && row.dossier.photos.length === 2));
assert(canoes.some(row => row.id === "tortuguero-mora-canoe-kayak"));
assert(canoes.every(row => row.activities.includes("canoe")));
const guacimoRoad = atlas.lines["suerre-escuela-pozas-road-osm"];
const guacimoCamp = records.find(row => row.id === "suerre-pozas-guacimo-camp-4x4");
const roadStart = guacimoCamp.dossier.stops.find(stop => stop.point === "suerre-school-road-start");
const roadFinish = guacimoCamp.dossier.stops.find(stop => stop.point === "pozas-guacimo-parking-osm");
assert.equal(guacimoCamp.dossier.line, "suerre-escuela-pozas-road-osm");
assert.deepEqual(guacimoRoad.coords[0], roadStart.coords);
assert.deepEqual(guacimoRoad.coords.at(-1), roadFinish.coords);
const caminar = records.find(row => row.id === "suerre-pozas-guacimo-hike-17");
assert.equal(caminar.dossier.track, "suerre-pozas-hike-field-2026");
assert(!caminar.dossier.line && !caminar.dossier.connectStops);

const dryOutings = find({ activity: "dry-slide" });
assert(dryOutings.some(row => row.id === "dinoland-pura-vida-dry-slide" && row.dossier.videos.length >= 2));
assert(dryOutings.every(row => row.activities.includes("dry-slide")));
const tesoroWeekend = dryOutings.find(row => row.id === "bajos-tesoro-dinoland-roof-2");
const tesoroRoute = atlas.lines[tesoroWeekend.dossier.line];
assert.deepEqual(tesoroRoute.stages, ["tesoro-walk-first-osm", "tesoro-dinoland-drive-osm"]);
for (const id of tesoroRoute.stages) {
  const part = atlas.lines[id];
  const [start, finish] = part.points.map(point => tesoroWeekend.dossier.stops.find(stop => stop.point === point));
  assert.deepEqual(part.coords[0], start.coords, id);
  assert.deepEqual(part.coords.at(-1), finish.coords, id);
}
assert(tesoroWeekend.stages[0].stops.includes("bajos-tesoro-rooftent-camp"));
assert(tesoroWeekend.stages[1].stops.includes("dinoland-pura-vida-dry-slide"));

const weekend = records.find(row => row.id === "miramar-punta-morales-roof-2");
const gpx = createGpx("План <гора> & берег", [{ title: weekend.title, line: atlas.lines[weekend.dossier.line], stops: weekend.dossier.stops }], atlas);
assert(gpx.includes("План &lt;гора&gt; &amp; берег"));
assert(gpx.includes("<trkseg>") && gpx.includes("https://www.openstreetmap.org/copyright"));
assert.equal((gpx.match(/<wpt /g) || []).length, weekend.dossier.stops.length);
const camino = records.find(row => atlas.lines[row.dossier?.line]?.source === "camino-maram-gpx-library");
const waypointOnly = createGpx(camino.title, [{ title: camino.title, line: atlas.lines[camino.dossier.line], stops: camino.dossier.stops }], atlas);
assert(waypointOnly.includes("<wpt ") && !waypointOnly.includes("<trk>"));
assert(find({ q: "sabanas oka" }).some(row => row.id === "sabana-oka"));
assert(find({ activity: "rooftent", transport: "4x4" }).some(row => row.id === "ganadito-roof"));
assert(find({ activity: "rooftent", material: "photo-video" }).some(row => row.id === "las-trillizas-roofcamp"));
assert(find({ material: "missing-photo" }).every(row => !row.dossier.photos?.length && !row.dossier.stageCover));
assert(find({ material: "missing-video" }).every(row => !row.dossier.videos?.length));
const channelOnlyCard = atlas.records.find(row => row.id === "jaco-utv-rey-100");
assert(channelOnlyCard.dossier.videoCollections.includes("axr-jaco-utv-video"));
assert(!channelOnlyCard.dossier.videos.length);
assert(find({ material: "missing-video" }).includes(channelOnlyCard));
const turrialbaCamp = records.find(row => row.id === "las-trillizas-roofcamp");
assert.deepEqual(turrialbaCamp.dossier.stops[0].coords, [9.9751212, -83.7055168]);
assert.equal(turrialbaCamp.dossier.line, "las-trillizas-first-walk-osm");
assert.equal(turrialbaCamp.dossier.connectStops, false);
assert.deepEqual(turrialbaCamp.dossier.stops.map(stop => stop.point),
  ["las-trillizas-reception", "las-trillizas-mapped-path-end", "las-trillizas-falls-area", "cinchona-trillizas-road"]);
assert.equal(turrialbaCamp.drive.lindora.point, "cinchona-trillizas-road");
const trillizasLine = atlas.lines[turrialbaCamp.dossier.line];
assert.equal(trillizasLine.source, "osm-trillizas-farm-path");
for (const stop of turrialbaCamp.dossier.stops.slice(2)) {
  assert(!trillizasLine.coords.some(coords => coords.join() === stop.coords.join()));
}
const azucarCamp = records.find(row => row.id === "arenal-azucar-view-fire");
assert(azucarCamp.activities.includes("rooftent") && azucarCamp.sleep.includes("roof"));
assert(azucarCamp.campsite.pitches.some(pitch => pitch.sleep.includes("roof") && pitch.fire === "designated"));
assert(!azucarCamp.schedule.weekdays.includes(2));
const pandoraHike = records.find(row => row.id === "turrialba-pandora-virtudes-21");
assert.equal(pandoraHike.distance, 20.68);
assert(pandoraHike.dossier.accessNotice && !pandoraHike.dossier.line && !pandoraHike.dossier.track);
const esmeraldaHike = records.find(row => row.id === "sucre-ciudad-esmeralda-35");
assert.equal(esmeraldaHike.distance, 3.5);
assert(!esmeraldaHike.dossier.line && !esmeraldaHike.dossier.track);
assert.equal(esmeraldaHike.drive.lindora.point, "la-vieja-sucre-base");
const monteCamp = records.find(row => row.id === "monte-sky-camping-orosi");
assert.deepEqual(atlas.lines[monteCamp.dossier.line].stages, ["monte-sky-road-osm", "monte-sky-house-walk-osm"]);
const lakeCamp = records.find(row => row.id === "mosqueritos-dota-lake-camp");
const lakeRoad = atlas.lines[lakeCamp.dossier.line];
assert.deepEqual(lakeRoad.coords[0], lakeCamp.dossier.stops[0].coords);
assert(lakeCamp.dossier.stops[1].coords[1] < -83.957);
const lakeTrail = records.find(row => row.id === "mosqueritos-dota-short-trail");
const mappedTrail = atlas.lines[lakeTrail.dossier.line];
assert.deepEqual(mappedTrail.coords[0], lakeTrail.dossier.stops[1].coords);
assert.deepEqual(mappedTrail.coords.at(-1), lakeTrail.dossier.stops[2].coords);
const mosqueritosTrack = records.find(row => row.id === "mosqueritos-dota-forest-loop-6");
assert.equal(mosqueritosTrack.dossier.trackKind, "track");
assert.equal(mosqueritosTrack.distance, 6.03);
assert(find({ transport: "noCar", region: "caribbean", duration: "three" }, "expeditions").some(row => row.id === "tortuguero-no-car"));
assert(find({ duration: "seven", activity: "mtb" }, "expeditions").some(row => row.id === "week-4x4-mtb"));
assert(find({ country: "pa", activity: "border", transport: "noCar" }).some(row => row.id === "sixaola-bocas-family-3"));
assert(find({ country: "ni", activity: "border" }).some(row => row.id === "tablillas-san-carlos-river-4"));
assert(find({ audience: "family-adults" }).some(row => row.id === "arenal-bike-camp-3"));
assert(find({ activity: "packraft", region: "central" }).some(row => row.id === "pejibaye-pack"));
assert(find({ km: "ten", activity: "hiking" }).some(row => row.id === "palo-verde-cerro-alto"));
assert(find({ km: "hundred", activity: "hiking", detail: "map" }, "expeditions").some(row => row.id === "el-camino-102"));
assert(find({ activity: "ebike", detail: "map" }).some(row => row.id === "pinilla-emtb"));
const routesWithLines = find({ detail: "line" });
const routesWithTracks = find({ detail: "track" });
const routesWithMapLinks = find({ detail: "route-map" });
assert.equal(routesWithLines.length, records.filter(row => row.dossier.line).length);
assert.equal(routesWithTracks.length, records.filter(row => row.dossier.trackKind === "track").length);
assert.equal(routesWithMapLinks.length, records.filter(row => row.dossier.trackKind === "map").length);
assert(routesWithLines.some(row => row.id === "talamanca-reef-surf-3"));
assert(routesWithTracks.some(row => row.id === "nicoya-bikepack-6"));
assert(routesWithTracks.some(row => row.id === "oropendola-guachipelin-walk"));
assert(routesWithMapLinks.some(row => row.id === "pejibaye-school-own-packraft"));
assert(!routesWithTracks.some(row => ["chira-glamp", "pejibaye-school-own-packraft"].includes(row.id)));
for (const id of ["nicoya-bikepack-6", "golfo-dulce-kayak-camp-3", "talamanca-reef-surf-3"]) {
  const dossier = records.find(row => row.id === id).dossier;
  assert(dossier.photos.length > 0 && dossier.galleries.length > 0 && dossier.videos.length > 0, id);
  assert(dossier.photos.every(photo => photo.author && photo.original && photo.licenseUrl), id);
}
assert(find({ activity: "ebike", region: "south" }).some(row => row.id === "uvita-ballena-chaman-ebike-loop"));
const jacoRide = find({ country: "cr", activity: "ebike", region: "centralpac", km: "short", detail: "map" })
  .find(row => row.id === "jaco-pastor-diaz-ebike-4");
assert(jacoRide?.dossier.stops.length === 3);
const jacoLine = atlas.lines[jacoRide.dossier.line];
assert.deepEqual(jacoLine.coords[0], jacoLine.coords.at(-1));
const jacoGpx = createGpx(jacoRide.title, [{ title: jacoRide.title, line: jacoLine, stops: jacoRide.dossier.stops }], atlas);
assert.equal((jacoGpx.match(/<trkpt /g) || []).length, jacoLine.coords.length);
assert(find({ activity: "ebike", region: "central", material: "report" })
  .some(row => row.id === "aserri-san-gabriel-dragon-emtb-56" && row.reportSources.includes("aserri-dragon-field-track")));
assert(find({ activity: "ebike", sleep: "roof", duration: "two" }, "expeditions")
  .some(row => row.id === "sardinal-sukka-ebike-weekend-2" && row.stages.length === 2));
assert(find({ country: "ni", region: "rivas-coast", activity: "surf" })
  .some(row => row.id === "playa-maderas-casa-oro-surf"));
const tentCircuit = find({ activity: "glamping", region: "centralpac", duration: "long", detail: "map" }, "expeditions")
  .find(row => row.id === "arenal-monteverde-savegre-family-tents-8");
assert(tentCircuit?.stages.length === 8 && tentCircuit.access.includes("4x4"));
const tentCircuitLine = atlas.lines[tentCircuit.dossier.line];
assert.equal(tentCircuitLine.stages.length, 3);
const tentCircuitGpx = createGpx(tentCircuit.title, [{
  title: tentCircuit.title, line: tentCircuitLine, stops: tentCircuit.dossier.stops,
}], atlas);
assert.equal((tentCircuitGpx.match(/<trkseg>/g) || []).length, 3);
const coasts = find({ activity: "rooftent", duration: "long" }, "expeditions")
  .find(row => row.id === "lindora-overland-two-coasts-21");
assert.equal(coasts.stages.length, 21);
const nights = coasts.stages.slice(0, -1).map(stage => stage.stops[0]);
assert.equal(new Set(nights).size, 12);
assert(nights.every(id => roofOptions.some(record => record.id === id)));
const coastRoads = atlas.lines[coasts.dossier.line];
assert.equal(coastRoads.stages.length, 18);
const byId = new Map(records.map(row => [row.id, row]));
{
  const area = { q: "Бихагуа и Рио-Селесте" };
  const local = find(area);
  assert(local.length >= 58 && local.every(row => row.area?.query === area.q));
  const camp = find({ ...area, campSleep: "roof", roofProof: "host" })
    .find(row => row.id === "katira-blue-river-cacao-camp");
  assert(camp.campsite.pitches.some(p => p.sleep.includes("roof") && p.roofEvidence?.kind === "host"));
  assert(!find({ ...area, campSleep: "roof", campFire: "private" }).some(row => row.id === camp.id));
  for (const [base, count, driver] of [
    ["lindora-blue-casitas-farm-5", 4, true], ["canas-bijagua-casitas-without-car-5", 3, false],
  ]) {
    const options = byId.get(base).variants.options;
    assert.equal(options.length, count);
    for (const { id } of options) {
      const trip = local.find(row => row.id === id);
      assert.equal(trip.stages.length, trip.days);
      assert(trip.stages.every(day => day.points.length && day.stops.length && day.sources.length));
      assert.equal(trip.access.includes("car"), driver);
      if (driver) {
        assert(camp.campTrips.includes(id) && trip.sleep.includes("roof"));
        const legs = trip.stages.flatMap(day => day.segments);
        assert.deepEqual(legs, atlas.lines[trip.dossier.line].stages);
        assert(legs.every(leg => atlas.lines[leg].source === "drive-osrm-fossgis"));
      } else {
        assert(trip.access.includes("transfer") && !trip.dossier.line);
      }
    }
  }
  for (const km of [7, 15]) {
    const id = "katira-rio-celeste-trail-" + km + "-2027";
    assert(find({ ...area, date: "2027-03-06", scheduled: "1" }).some(row => row.id === id && row.distance === km));
    assert(!find({ ...area, date: "2027-03-07" }).some(row => row.id === id));
  }
}
{
  const area = { q: "Сан-Карлос и Каньо-Негро" };
  const local = find(area);
  assert(local.length >= 61 && local.every(row => row.area?.query === area.q));
  const roof = byId.get("lindora-poponjoche-maquenque-6");
  const transit = byId.get("quesada-cano-negro-no-car-4");
  for (const base of [roof, transit]) {
    assert.equal(base.variants.options.length, 4);
    for (const { id } of base.variants.options) {
      const trip = local.find(row => row.id === id);
      assert.equal(trip.days, trip.stages.length);
      assert(trip.stages.every(day => day.points.length && day.stops.length && day.sources.length));
      if (base === transit) {
        assert(!trip.access.includes("car") && trip.access.includes("transfer"));
        assert(!trip.dossier.line);
      } else {
        const ids = trip.stages.flatMap(day => day.segments);
        assert.deepEqual(ids, atlas.lines[trip.dossier.line].stages);
        for (const leg of ids) {
          assert.equal(atlas.lines[leg].source, "drive-osrm-fossgis");
          assert(!atlas.lines[leg].points.includes("north-maquenque-lodge"));
        }
      }
    }
  }
  assert(transit.access.includes("public"));
  const roofCamps = find({ ...area, campSleep: "roof" });
  const pop = roofCamps.find(row => row.id === "cano-negro-poponjoche-rooftent");
  assert(pop.campTrips.includes(roof.id));
  assert(pop.campsite.pitches.some(p => p.roofEvidence?.kind === "guide" && p.fire === "unknown"));
  const camp = byId.get("marsella-recreo-verde-camping");
  assert(!roofCamps.some(row => row.id === camp.id));
  assert(camp.campTrips.includes("lindora-recreo-lagarto-5"));
  const pitch = camp.campsite.pitches[0];
  assert.deepEqual(pitch.sleep, ["tent"]);
  assert.equal(pitch.fire, "unknown");
  assert.equal(familyEstimate(pitch, 5, 2, "6,9").total, 115000);
  assert.equal(familyEstimate(pitch, 6, 2, "0,6,9").total, undefined);
}
{
  const area = { q: "Мансанильо и Бананито" };
  const local = find(area);
  assert(local.length >= 40 && local.every(row => row.area?.query === area.q));
  const bus = byId.get("san-jose-cocles-ara-mepe-4");
  assert(bus.access.includes("public") && bus.access.includes("transfer") && !bus.access.includes("car"));
  assert.equal(bus.variants.options.length, 5);
  for (const { id } of bus.variants.options) {
    const trip = local.find(item => item.id === id);
    assert(trip && trip.stages.length === trip.days && trip.stages.every(day => day.points.length));
    if (trip.dossier.line) {
      assert.deepEqual(trip.stages.flatMap(day => day.segments || []), atlas.lines[trip.dossier.line].stages);
    }
  }
  const kaniki = find({ ...area, campSleep: "roof" }).find(row => row.id === "kaniki-gandoca-roof");
  assert(kaniki?.campTrips.includes("lindora-kaniki-cocles-5"));
  assert(kaniki.campsite.pitches.some(p => p.roofEvidence?.kind === "guide" && p.fire === "unknown"));
  const lodge = byId.get("lindora-bananito-manzanillo-6");
  assert(!lodge.activities.includes("camping") && lodge.access.includes("transfer"));
  assert(!byId.get("manzanillo-gandoca-crossing-3").audience.includes("family-mid"));
  const cycle = byId.get("cocles-ara-ride-walk");
  const legs = atlas.lines[cycle.dossier.line].stages;
  assert.equal(legs.length, 2);
  assert(!legs.some(id => atlas.lines[id].points.includes("ara-green-macaw-station")));
  for (const id of ["manzanillo-grande-sand-run", "puerto-viejo-coastal-path-run", "puerto-viejo-negra-beach-run"]) {
    assert.equal(byId.get(id).dossier.trackKind, "map");
  }
}
{
  const area = { q: "Сан-Вито и Кото-Брус" };
  const local = find(area);
  assert(local.length >= 37 && local.every(row => row.area?.query === area.q));
  const bus = byId.get("san-jose-san-vito-tracopa-4");
  assert(bus.access.includes("public") && bus.access.includes("transfer") && !bus.access.includes("car"));
  assert.equal(bus.stages.length, 4);
  for (const { id } of bus.variants.options) {
    const trip = local.find(item => item.id === id);
    assert(trip && trip.stages.length === trip.days && trip.stages.every(day => day.points.length));
    if (trip.dossier.line) {
      assert.deepEqual(trip.stages.flatMap(day => day.segments || []), atlas.lines[trip.dossier.line].stages);
    }
  }
  const tents = find({ ...area, campSleep: "tent" });
  for (const [site, itinerary] of [
    ["los-chocuacos-potrero-grande-camping", "lindora-chocuacos-cantaros-5"],
    ["finca-palo-hueco-coto-brus", "sabalito-mellizas-palo-hueco-4"],
  ]) {
    const camp = tents.find(row => row.id === site);
    assert(camp?.campTrips.includes(itinerary), site);
    assert(!find({ ...area, campSleep: "roof" }).some(row => row.id === site), site);
    assert(camp.campsite.pitches.every(pitch => pitch.fire === "unknown"));
  }
  const legs = byId.get("sabalito-mellizas-palo-hueco-4").stages.flatMap(day => day.segments || []);
  assert(!legs.some(id => atlas.lines[id].points.includes("palo-hueco-turismo")));
  const falls = byId.get("san-vito-cataratas-coto-brus-6");
  assert(falls.level === "hard" && !falls.audience.includes("family-mid"));
  const related = atlas.social.postIndex.find(post => post.url.includes("/DePeZO_u9hH/"));
  assert(related?.places.length === 0 && related.inspiration.id === falls.id);
}
const fincaSearch = { q: "Финки на выходные" };
const fincaResults = find(fincaSearch);
assert(fincaResults.length >= 40 && fincaResults.every(row => row.area?.query === fincaSearch.q));
const fincaRoof = find({ ...fincaSearch, campSleep: "roof" }).map(row => row.id);
for (const id of ["poas-caprina-roof-camp", "monteverde-turin-roof-camp", "monteverde-aquarius-rooftent"]) {
  assert(fincaRoof.includes(id), id);
}
for (const id of ["el-peregrino-santa-ana", "el-patio-escazu", "caba-victoria-poas", "bosque-caricias-ranchos",
  "monte-sky-camping-orosi", "la-marta", "finca-koki", "finca-colasa-view-campfire"]) {
  assert(fincaResults.some(row => row.id === id) && !fincaRoof.includes(id), id);
}
assert(byId.get("la-marta").campsite.pitches.every(pitch => pitch.fire === "shared"));
assert(byId.get("poas-caprina-roof-camp").nearbyLodging.some(site => site.id === "caba-victoria-poas"));
assert(byId.get("poas-caprina-roof-camp").outings.some(site => site.id === "victoria-dairy-atv-2h"));
const fincaDrives = find({ q: "Автотуры по финкам" });
assert(fincaDrives.length >= 5 && fincaDrives.every(row => row.kind === "trip"));
for (const trip of fincaDrives) {
  assert(trip.stages.length === trip.days && trip.stages.every(s => s.stops.length && s.points.length));
  const segments = trip.stages.flatMap(s => s.segments || []);
  assert.deepEqual(segments, atlas.lines[trip.dossier.line].stages);
  assert.equal(atlas.lines[segments[0]].points[0], "lindora-public-start");
  assert.equal(atlas.lines[segments.at(-1)].points.at(-1), "lindora-public-start");
}

{
  // A map of the network is a reference, not a surveyed GPX track.
  const coast = find({ q: "Данта и Кончаль" });
  const foothills = find({ q: "Курубанде и Буэна-Виста" });
  const family = find({ region: "guanacaste", transport: "noCar", audience: "family-mid" }, "expeditions");
  for (const [id, days] of [["lir-danta-family-transfer-3", 3], ["lir-buena-vista-family-transfer-4", 4], ["lir-danta-conchal-transfer-6", 6]]) {
    const trip = byId.get(id);
    assert(family.includes(trip));
    assert.deepEqual(trip.access, ["transfer"]);
    assert.equal(trip.stages.length, days);
    assert(trip.stages.every(stage => stage.stops.length && stage.points.length && stage.sources.length));
    assert.notEqual(trip.area.point, "guanacaste-airport-lir");
    assert(trip.area.point && trip.dossier.connectStops === false);
  }
  assert(coast.includes(byId.get("lir-danta-family-transfer-3")));
  assert(foothills.includes(byId.get("lir-buena-vista-family-transfer-4")));
  for (const [id, km] of [["danta-punta-penca", 1.3], ["danta-dantita-forest-23", 2.3], ["danta-guachipelines-38", 3.8],
    ["danta-cresta-full-43", 4.3], ["danta-mchenry-windy", 4.1], ["danta-el-cielo-full-125", 12.5]]) {
    const row = byId.get(id);
    assert(coast.includes(row));
    assert.equal(row.distance, km);
    assert.equal(atlas.sources[row.dossier.track].kind, "map");
    assert(!row.dossier.line && row.dossier.connectStops === false);
  }
  assert.equal(byId.get("danta-el-cielo").distance, null);
  for (const id of ["danta-mtb-carrot-16", "danta-little-loop-mtb"]) {
    assert.equal(byId.get(id).bikeAccess.kind, "restricted");
    assert(!find({ activity: "ebike" }).includes(byId.get(id)));
  }
  const eventIds = (q, date) => find({ q, date, kind: "event", scheduled: "1" }).map(row => row.id);
  assert.deepEqual(eventIds("XTERRA", "2027-08-20"), []);
  assert.deepEqual(eventIds("XTERRA", "2027-08-21").sort(),
    ["11", "239", "36", "55", "kids"].map(s => "xterra-danta-" + s + "-2027"));
  assert.deepEqual(eventIds("XTERRA", "2027-08-22").sort(),
    ["full", "sprint", "swim"].map(s => "xterra-danta-" + s + "-2027"));
  assert.deepEqual(eventIds("XTERRA", "2027-08-23"), []);
  assert.deepEqual(eventIds("The Pacific Race", "2027-04-30"), ["pacific-race-leyenda-172-2027"]);
  const cycling = eventIds("The Pacific Race", "2027-05-01").map(id => byId.get(id));
  assert.deepEqual(cycling.map(row => row.distance).sort((a,b) => a - b), [51,87,172]);
  assert(cycling.every(row => row.bikeAccess.kind === "event"));
  assert.deepEqual(eventIds("The Pacific Race", "2027-05-02"), []);
  assert(eventIds("Ареналя", "2027-05-29").includes("vuelta-arenal-107"));
  assert(!eventIds("Ареналя", "2027-05-30").includes("vuelta-arenal-107"));
  const camp = byId.get("curubande-don-rafa-rooftent");
  assert(find({ campSleep: "roof", campFire: "designated" }).includes(camp));
  assert(!find({ campSleep: "roof", campFire: "private" }).includes(camp));
  const road = byId.get("lindora-don-rafa-danta-mtb-5");
  const outgoing = campApproaches(road, byId);
  assert(outgoing.some(item => item.camp === camp && item.place.id === "rincon-mtb" && item.days.includes(2)));
  const line = atlas.lines[road.dossier.line];
  assert.deepEqual(road.stages.flatMap(day => day.segments), line.stages);
  assert.deepEqual(road.stages[3].segments, []);
  const gpx = createGpx(road.title, [{ title: road.title, stops: road.dossier.stops, line }], atlas);
  assert.equal((gpx.match(/<trkseg>/g) || []).length, 5);
  for (const id of ["buena-vista-three-falls-hike", "buena-vista-three-falls-horse"]) {
    const row = byId.get(id);
    assert(!row.audience.includes("family-mid"));
    assert.match(row.conditions, /с 11 лет/);
    assert.match(row.conditions, /запрещено/);
    assert(row.sources.some(key => atlas.sources[key].url.includes("general-rules-for-activities")));
  }
}

{
  const area = find({ q: "Aranjuez" });
  const main = byId.get("aranjuez-encanto");
  assert.equal(area[0], main);
  assert.deepEqual(area, find({ q: "Аранхуэс" }));
  const approaches = main.variants.options.map(({ id }) => byId.get(id));
  assert.deepEqual(approaches.map(row => row.distance), [3, 5, 8, 11, 12]);
  assert(approaches.every(row => area.includes(row) && row.dossier.connectStops === false));
  const tour = byId.get("aranjuez-sitios-2027-01-23");
  assert.equal(tour.area.point, "arj-sb");
  assert.equal(tour.dossier.stops[0].point, "san-jose-teatro-nacional-building");
  for (const date of ["2027-01-16", "2027-01-23", "2027-01-30"]) {
    assert.equal(find({ date, scheduled: "1" }).includes(tour), date === "2027-01-23");
  }
  const farm = byId.get("vistas-encanto-camp");
  assert(find({ campSleep: "tent" }).includes(farm));
  assert(!find({ campSleep: "roof" }).includes(farm));
  assert(!find({ campFire: "allowed" }).includes(farm));
  const trips = byId.get("lindora-aranjuez-pura-vista-3").variants.options.map(({ id }) => byId.get(id));
  assert.equal(trips.length, 4);
  for (const row of trips) {
    assert(area.includes(row));
    const { stops, line } = row.dossier;
    const segments = row.stages.flatMap(stage => stage.segments || []);
    assert.deepEqual(segments, atlas.lines[line]?.stages || []);
    for (let i = 1; i < segments.length; i++) {
      assert.deepEqual(atlas.lines[segments[i - 1]].coords.at(-1), atlas.lines[segments[i]].coords[0], row.id);
    }
    const file = createGpx(row.title, [{ title: row.title, line: atlas.lines[line], stops }], atlas);
    assert.equal((file.match(/<trk>/g) || []).length, segments.length, row.id);
    assert.equal((file.match(/<wpt /g) || []).length, stops.length, row.id);
  }
}
{
  const trip = byId.get("lindora-samy-family-coasts-14");
  const approaches = campApproaches(trip, byId);
  const select = qs => tripPitchRows(approaches, new URLSearchParams(qs), atlas.sources);
  const familyOnly = { campFamily: "1" };
  const rates = pitchRows(find(familyOnly), weekendCriteria(new URLSearchParams(familyOnly)), atlas.sources);
  assert(rates.length >= 22 && rates.every(row => row.ageSource && row.ageRate));
  assert(pitchCsv(rates, "lindora", "https://example.org/").includes("Источник детского тарифа"));
  const bocas = byId.get("bocas-tranquilo-bay-family-kayak");
  assert.equal(bocas.dossier.connectStops, false);
  assert(!bocas.schedule.weekdays.includes(7));
  assert(byId.get("sixaola-bocas-colon-bastimentos-family-5").stages[3].stops.includes(bocas.id));
  const agesQuery = { campSleep: "roof", campFamily: "1", campGuests: "4", campNights: "2", campAges: "5, 11" };
  const familyRows = select({ ...agesQuery, campDay: "2", campMinutes: "30" });
  const sugar = familyRows.find(row => row.camp.id === "arenal-azucar-view-fire");
  assert(sugar && sugar.days.includes(2) && sugar.link.minutes <= 30);
  assert.match(sugar.estimate, /44\s*000 ₡.*Nacional/i);
  assert(sugar.ageSource?.url.startsWith("https://"));
  const familyCsv = tripCampCsv(trip, familyRows, atlas.sources, "https://example.org/");
  assert(familyCsv.includes(sugar.ageSource.url) && familyCsv.includes("5, 11"));
  const priced = pitchRows(find(agesQuery), weekendCriteria(new URLSearchParams(agesQuery)), atlas.sources);
  assert(priced.some(r => r.pitch === sugar.pitch));
  assert(priced.every(r => r.ageRate && r.estimate.includes("≈") && r.pitch.sleep.includes("roof")));
  assert(!priced.some(r => r.record.id === "monteverde-turin-roof-camp"));
  assert(!find({ ...agesQuery, campFire: "private" }).some(r => r.id === "arenal-azucar-view-fire"));
  const tableCsv = pitchCsv(priced, "lindora", "https://example.org/");
  assert.match(tableCsv, /44\s*000 ₡/);
  assert(tableCsv.includes("Источник детского тарифа") && tableCsv.includes(sugar.ageSource.url));
  assert.deepEqual(familyParty("0 9, 17", 4), { ages: [0, 9, 17], adults: 1 });
  const priceFor = (id, ages) => familyEstimate(byId.get(id).campsite.pitches[0], 4, 1, ages);
  assert.equal(priceFor("grecia-trapiches-camp", "2,7").total, 19000);
  assert.equal(priceFor("el-castillo-fogata-camp", "8,9").total, 15000);
  assert.equal(priceFor("babsita-roof-estrella", "6,7").total, 30);
  assert.equal(priceFor("babsita-roof-estrella", "6,7").currency, "USD");
  assert.equal(priceFor("monteverde-turin-roof-camp", "4,6").total, 18500);
  assert.match(priceFor("monteverde-turin-roof-camp", "5,6").message, /5 лет/);
  assert.equal(priceFor("camp-ranoyoca", "9,10").total, undefined);
  assert.equal(priceFor("camp-ranoyoca", "0,3").total, 7500);
  for (const ages of ["0,11", "4,12", "5,18", "-1", "2.5", "8,9,11,12", "7 лет", "4,,6", ",2", "6;"]) {
    assert.equal(familyEstimate(sugar.pitch, 4, 1, ages).total, undefined);
  }
  assert.equal(familyEstimate({ ...sugar.pitch, minGuests: 5 }, 4, 1, "7,8").total, undefined);
  assert.equal(familyEstimate(sugar.pitch, 4, 0, "7,8").total, undefined);
  assert.equal(familyEstimate({price: {amount: 100}}, 4, 1, "7,8").total, undefined);
  assert.match(pitchEstimate(sugar.pitch, 4, 2), /68\s*000 ₡/);
  assert.deepEqual(byId.get("buen-camino-san-mateo-emtb").schedule.weekdays, [1, 3, 4, 5, 6, 7]);
  const roofRows = select("campSleep=roof");
  assert(roofRows.every(row => ["host", "guide"].includes(row.pitch.roofEvidence?.kind)));
  assert(roofRows.some(row => row.days.includes(4) && row.camp.id === "malpais-mar-azul-beach-camp"));
  const short = select("campSleep=roof&campDay=2&campMinutes=30&campGuests=4");
  assert(short.every(row => row.days.includes(2) && row.link.minutes <= 30 && row.end.point === "mistico-park-entry"));
  assert(short.some(row => row.place.id === "mistico" && row.camp.id === "arenal-azucar-view-fire"));
  assert(rootsAtGate("santa-elena-reserve-local", "st-elena-reserva"));
  assert(rootsAtGate("mistico", "mistico-park-entry"));
  function rootsAtGate(id, point) {
    const links = records.flatMap(r => (r.outings || []).filter(o => o.id === id));
    return links.length > 0 && links.every(link => link.point === point) && byId.get(id).drive.lindora.point === point;
  }
  const csv = tripCampCsv(trip, short, atlas.sources, "https://example.org/");
  assert(csv.includes("#place/mistico") && csv.includes("maps/dir/"));
  assert(!csv.includes("malpais-mar-azul"));
  assert.deepEqual(campApproaches(byId.get("cartago-escapadita-transporte-2"), byId), []);
  for (const t of records.filter(r => r.stages)) {
    const links = campApproaches(t, byId);
    const lines = tripPitchRows(links, new URLSearchParams("campSleep=roof"), atlas.sources);
    for (const line of lines) {
      assert(line.days.every(day => t.stages.some(s => s.day === day && s.stops.includes(line.place.id))));
      assert(line.start.coords?.length === 2 && line.end.coords?.length === 2 && line.link.minutes <= 60);
      assert(atlas.sources[line.pitch.roofEvidence.source].url);
    }
  }
}
{
  for (const key of ["barva-adventure-emtb-guided", "lindora-barva-camp-emtb-2"]) {
    assert.equal(byId.get(key).bikeAccess.kind, "check");
  }
  const sites = byId.get("escapadita").campsite.pitches;
  const vip = sites.find(p => p.fire === "private");
  const forest = sites.find(p => p.amenities.includes("view"));
  assert(vip && forest && vip !== forest);
  assert(!sites.some(p => p.sleep.includes("roof")));
  assert.match(pitchEstimate(forest, 4), /21\s*000 ₡/);
  assert.match(pitchEstimate(vip, 4), /24\s*000 ₡/);
  assert.match(pitchEstimate(vip, 4, 2), /40\s*000 ₡.*без доплат за машину и участок/);
  const barva = byId.get("barva-adventure-4x4-camp").campsite.pitches[0];
  assert.match(pitchEstimate(barva, 4, 2), /52\s*000 ₡/);
  for (const value of [null, 0, 1.5, -2, Infinity, NaN, Number.MAX_SAFE_INTEGER]) {
    assert.equal(pitchEstimate(vip, value), "");
    assert.equal(pitchEstimate(vip, 4, value), "");
  }
  assert.equal(pitchEstimate({ ...vip, minGuests: 5 }, 4), "");
  const unknown = { price: { unit: "person", currency: "CRC", amount: 4500 } };
  assert.equal(pitchEstimate(unknown, 4), "");
  const pair = { price: { ...unknown.price, unit: "pair-night" } };
  assert.equal(pitchEstimate(pair, 3), "");
  assert.match(pitchEstimate(pair, 2, 2), /9\s*000 ₡/);
  const query = { campSleep: "tent", campFire: "private", driveMax: "60", campGuests: "4", campNights: "1" };
  const matches = pitchRows(find(query), weekendCriteria(new URLSearchParams(query)), atlas.sources);
  const escRows = matches.filter(row => row.record.id === "escapadita");
  assert.equal(escRows.length, 1);
  assert.equal(escRows[0].pitch, vip);
  assert.match(pitchCsv(escRows, "lindora", "https://example.org/atlas/"), /24\s*000 ₡/);
  for (const id of ["cartago-escapadita-transporte-2", "valle-azul-costa-rica-secreta-5"]) {
    assert(!byId.get(id).dossier.line);
    assert.equal(byId.get(id).dossier.connectStops, false);
  }
}
{
  const trip = byId.get("lindora-indigo-san-luis-emtb-3");
  const line = atlas.lines[trip.dossier.line];
  assert.equal(trip.bikeAccess.stage, 2);
  assert.deepEqual(trip.stages.flatMap(stage => stage.segments), line.stages);
  const plan = roadPlan(line, atlas.lines);
  const days = trip.stages.map(stage => roadPlan(stageLine(stage, line, atlas.lines, false), atlas.lines));
  assert(plan.fuel && plan.markets && days.every(day => day.fuel));
  assert.equal(plan.items.length, new Set(days.flatMap(d => d.items.map(item => item.id))).size);
  const route = { title: trip.title, stops: trip.dossier.stops, line };
  const plain = createGpx(trip.title, [route], atlas);
  const marked = createGpx(trip.title, [{ ...route, includeServices: true }], atlas);
  assert.equal((marked.match(/<wpt /g) || []).length, trip.dossier.stops.length + plan.items.length);
  assert.equal(marked.slice(marked.indexOf("<trk>")), plain.slice(plain.indexOf("<trk>")));
  assert(!roadPlan({ ...line, stages: [], water: true }, atlas.lines));
  assert(!roadPlan(undefined, atlas.lines));
  assert(roadPlan({ source: "drive-osrm-fossgis", coords: [[9, -84], [10, -84]] }, {}).warning);
  for (const leg of Object.values(atlas.lines).filter(segment => segment.services)) {
    assert(!leg.water && leg.source === "drive-osrm-fossgis");
    let previous = 0;
    for (const item of leg.services) {
      assert(item.km >= previous && item.offset >= 0 && item.offset <= (item.kind === "fuel" ? 220 : 350));
      assert(atlas.sources[item.source] && item.coords.every(Number.isFinite));
      previous = item.km;
    }
  }
  const single = byId.get("lindora-zarcero-ramon-1");
  const road = atlas.lines[single.dossier.line];
  assert.equal(stageLine(single.stages[0], road, atlas.lines, true), road);
  assert(!stageLine(single.stages[0], road, atlas.lines, false));
}
const closures = text => matchingClosures(atlas.closedPlaces, text).map(place => place.id);
for (const name of ["La Cayetana", "Финка Кайетана", "Cayetana, Coris", "cayétana"]) {
  assert.deepEqual(closures(name), ["cayetana-coris"]);
}
for (const name of ["", "finca", "финка", "La", "Coris", "Cayetana Tortuguero"]) assert.deepEqual(closures(name), []);
assert(!find({ q: "Cayetana" }).length);
assert(!byId.has("cayetana-coris"));
assert(find({ campSleep: "roof" }).some(place => place.id === "canas-girasoles-roof-camp"));
assert(!find({ campSleep: "roof", campFire: "private" }).some(place => place.id === "canas-girasoles-roof-camp"));
assert(!find({ campSleep: "roof" }).some(place => place.id === "grecia-trapiches-camp"));
assert(byId.get("grecia-trapiches-camp").campsite.pitches[0].privacy === "private");
assert(!byId.get("pacuarito-la-cima-4x4-camp").drive);
for (const [id, days] of [["lindora-playon-carara-2", 2], ["lindora-trapiches-alsacia-2", 2],
  ["lindora-pelado-girasoles-roof-2", 2], ["lindora-mora-samara-surf-3", 3], ["lindora-azul-carara-casalta-kayak-4", 4]]) {
  const route = byId.get(id);
  assert.equal(route.stages.length, days);
  assert.equal(atlas.lines[route.dossier.line].stages.length, days);
  assert(route.stages.every(stage => stage.stops.length && stage.segments.length === 1));
}
for (const [id, shape, gain, minutes] of [
  ["escazu-torrotillo-quesera-164", "loop", 1087, 389],
  ["escazu-rompepechos-quesera-154", "loop", 1263, 593],
  ["escazu-bebedero-torrotillo-1796", "oneway", 1531, undefined],
]) {
  const hike = byId.get(id);
  assert(find({ ...picoShape, shape }).includes(hike), id);
  assert.equal(hike.dossier.profile.gain, gain);
  assert.equal(hike.dossier.profile.minutes, minutes);
  assert.equal(atlas.sources[hike.dossier.track].kind, "track");
  assert.equal(hike.dossier.connectStops, false);
}
const shortHike = byId.get("escazu-torrotillo-londres-148");
assert.equal(shortHike.distance, 14.81);
assert(!find(picoShape).includes(shortHike));
assert.equal(byId.get("san-jose-barrio-chino-walk").dossier.stops.length, 5);
for (const [camp, trip, mode] of [
  ["san-vicente-pura-calma-roof", "lindora-zarcero-calma-2", "roof"],
  ["curubande-don-rafa-rooftent", "lindora-don-rafa-morocochas-2", "roof"],
  ["grecia-trapiches-camp", "lindora-guacima-trapiches-sarchi-2", "tent"],
]) {
  const place = byId.get(camp);
  const conditions = { campTrip: "two", campSleep: mode };
  assert(find(conditions).includes(place), camp);
  assert(matchingCampTrips(place, byId, weekendCriteria(new URLSearchParams(conditions))).some(t => t.id === trip), trip);
  assert(!find({ ...conditions, campFire: "private" }).includes(place));
  const route = byId.get(trip);
  assert.equal(atlas.lines[route.dossier.line].stages.length, 2);
  assert.equal(route.stages.length, 2);
}
assert(!find({ campSleep: "roof" }).includes(byId.get("grecia-trapiches-camp")));
const parksDay = byId.get("lindora-zarcero-ramon-1");
assert(!parksDay.activities.includes("camping") && atlas.lines[parksDay.dossier.line].coords.length > 1);
const donRafaCamp = byId.get("curubande-don-rafa-rooftent");
const threeDayRoof = { campTrip: "three", campSleep: "roof", campFire: "allowed" };
assert(find(threeDayRoof).includes(donRafaCamp));
assert(!find({ ...threeDayRoof, campFire: "private" }).includes(donRafaCamp));
const selectedTrips = matchingCampTrips(donRafaCamp, byId, weekendCriteria(new URLSearchParams(threeDayRoof)));
assert(selectedTrips.some(trip => trip.id === "lindora-don-rafa-thermals-4x4-3"));
assert(selectedTrips.every(trip => trip.days === 3 && trip.sleep.includes("roof")));
assert(!matchingCampTrips(donRafaCamp, new Map(), weekendCriteria(new URLSearchParams(threeDayRoof))).length);
const lunaCamp = byId.get("bagaces-luna-del-llano-camp");
assert(find({ campTrip: "two", campSleep: "tent", campFire: "designated" }).includes(lunaCamp));
assert(!find({ campTrip: "two", campSleep: "roof" }).includes(lunaCamp));
assert(find({ campTrip: "two", outing: "waterfall" }).includes(lunaCamp));
assert.equal(find({ campTrip: "bad-value" }).length, records.length);
for (const camp of records.filter(row => row.campTrips)) {
  assert(camp.campsite && !camp.dossier.accessNotice);
  assert.equal(camp.campTrips.length, new Set(camp.campTrips).size);
  for (const id of camp.campTrips) {
    const trip = byId.get(id);
    assert(trip.days >= 2 && !trip.dossier.accessNotice && trip.activities.includes("camping"));
    assert(trip.stages.some(stage => stage.stops.includes(camp.id)));
  }
}
assert.equal(byId.get("bandera-tortuga-feliz-camp").campsite.pitches[1].price.unit, "pair-night");
assert.equal(byId.get("pila-altamira-camp-weekend").campsite.pitches[0].fire, "prohibited");
assert(byId.get("coco-kuna-vela-morning").drive.lindora.point === "coco-claudio-gloria");
for (const [sourceId, counts] of [
  ["lindora-irazu-turrialba-roof-3", [1, 1, 1]],
  ["lindora-arenal-three-farms-4", [1, 1, 2, 2]],
  [coasts.id, coasts.stages.map(stage => [6, 8, 16].includes(stage.day) ? 0 : 1)],
]) {
  const template = byId.get(sourceId);
  const days = template.stages.map(stage => ({ entries: stage.stops.map(recordId => ({ recordId })) }));
  const navigation = tripNavigation({ days, sourceId }, byId, atlas.lines);
  assert(navigation.intact);
  assert.deepEqual(navigation.days.map(day => (createGpx(day.title, [day], atlas).match(/<trk>/g) || []).length), counts);
  days[0].entries = [{ recordId: "aserri-dragon-legua-loop-16" }];
  const edited = tripNavigation({ days, sourceId }, byId, atlas.lines);
  assert(!edited.intact && edited.days[0].edited && !edited.days[0].line);
  assert(edited.days[0].accessNote && edited.days[0].stops[0].point === "dragon-legua");
  assert(!edited.routes.some(route => route.line === atlas.lines[template.dossier.line]));
  assert(edited.days[1].original && edited.days[1].line);
}
const tapantiRoad = coasts.dossier.stops.find(stop => stop.point === "tapanti-calle-road-approach");
assert.deepEqual(atlas.lines["two-coasts-car-day-18"].coords.at(-1), tapantiRoad.coords);
assert.deepEqual(atlas.lines["two-coasts-car-day-19"].coords[0], tapantiRoad.coords);
const coastGpx = createGpx(coasts.title, [{ title: coasts.title, line: coastRoads, stops: coasts.dossier.stops }], atlas);
assert.equal((coastGpx.match(/<trk>/g) || []).length, 18);
assert.equal((coastGpx.match(/<wpt /g) || []).length, 30);
for (const id of ["puntarenas-quesera-tortuga", "papagayo-huevos-nacascolito-jicaro", "monteverde-moon-expedition-99"]) {
  const route = records.find(row => row.id === id);
  assert(!route.dossier.connectStops && !route.dossier.line && route.dossier.stops.length >= 3);
}
assert(find({ activity: "rooftent", region: "nicoya" }).some(row => row.id === "junquillal-malinches-rooftent"));
assert(find({ activity: "scuba", sleep: "liveaboard", duration: "long" }, "expeditions")
  .some(row => row.id === "cocos-sea-hunter-11-liveaboard"));
assert(find({ country: "pa", region: "chiriqui-coast", activity: "boat" })
  .some(row => row.id === "paso-canoas-boca-chica-family-4"));
for (const [id, dayCount, waterCount] of [
  ["lindora-poas-koki-caprina-2", 2, 0], ["lindora-herradura-sup-tortuga-3", 3, 0],
  ["lindora-parrita-potrilla-estero-2", 2, 0], ["lindora-fortuna-sonafluca-bike-3", 3, 0],
  ["lindora-cahuita-shalton-fishing-3", 3, 0], ["lindora-potrero-catalinas-azul-3", 3, 0],
  ["lindora-cachi-angostura-paddle-2", 2, 0],
  ["lindora-acosta-la-troja-camp-2", 2, 0], ["lindora-katira-tent-2", 2, 0],
  ["lindora-bagaces-miravalles-katira-3", 3, 0], ["lindora-pavona-boat-canoe-3", 3, 3],
]) {
  const trip = records.find(row => row.id === id);
  const line = atlas.lines[trip.dossier.line];
  assert.equal(trip.stages.length, dayCount);
  assert.deepEqual(trip.stages.flatMap(day => day.segments), line.stages);
  assert.equal(line.stages.filter(seg => atlas.lines[seg].water).length, waterCount);
  const gpx = createGpx(trip.title, [{ title: trip.title, line, stops: trip.dossier.stops }], atlas);
  assert.equal((gpx.match(/<trkseg>/g) || []).length, line.stages.length - waterCount);
  assert.equal((gpx.match(/<wpt /g) || []).length, trip.dossier.stops.length);
}
const herraduraCamp = byId.get("camp-camping-herradura-sol-y-luna");
assert(!roofOptions.includes(herraduraCamp));
assert(find({ campSleep: "roof", roofProof: "vehicle" }).includes(herraduraCamp));
assert(!herraduraCamp.dossier.contacts.some(c => c.whatsapp));
assert(!byId.get("camp-rvincr-la-paz-rio-celeste").dossier.contacts.some(c => c.whatsapp));
const caprina = byId.get("poas-caprina-roof-camp");
const pitchHost = pitchWhatsApp(caprina.campsite.pitches[0], caprina.dossier.contacts);
assert.equal(pitchHost.url, "https://wa.me/50671140678");
assert.equal(pitchWhatsApp(herraduraCamp.campsite.pitches[0], herraduraCamp.dossier.contacts), null);
assert.equal(pitchWhatsApp({ sources: ["other"] }, caprina.dossier.contacts), null);
for (const url of ["https://example.org/wa.me/50671140678", "https://wa.me/123", "https://wa.me/50671140678?text=hello"]) {
  assert.equal(pitchWhatsApp({ sources: ["a"] }, [{ source: "a", url }]), null);
}
const kokiPitches = byId.get("finca-koki").campsite.pitches;
assert.equal(kokiPitches.length, 2);
assert(kokiPitches.every(pitch => pitch.requestName && pitch.fire === "designated"));
assert(new Set(kokiPitches.map(pitch => pitch.requestName)).size === 2);
assert(!byId.get("camp-camping-cacao-beach").drive);
assert(!byId.get("lindora-potrero-catalinas-azul-3").activities.includes("camping"));
assert.deepEqual(byId.get("camp-adventure-camping-la-bijagua").access, ["4x4"]);
assert.equal(byId.get("camp-adventure-camping-la-bijagua").campsite.pitches[0].price.unit, "tent");
assert.equal(byId.get("camp-cabinas-florencia-camping-rooms-shalton").campsite.pitches[0].price.unit, "pair-night");
assert(!byId.get("fortuna-royal-corin-thermal-16").audience.includes("family-small"));
assert.deepEqual(byId.get("uvita-art-villas-coco-4x4").access, ["4x4"]);
for (const id of ["uvita-art-villas-coco-4x4", "cocles-le-cameleon-family-stay",
    "fortuna-royal-corin-thermal-16", "puerto-viejo-umami-garden-spa"]) {
  const hotel = byId.get(id);
  assert(hotel.dossier.videos.length && hotel.dossier.contacts.length && hotel.dossier.stops.length);
  const mentions = atlas.social.postIndex.filter(item => item.places.includes(id));
  assert(mentions.length >= 3 && mentions.every(post => post.hasText && hotel.reportSources.includes(post.source)));
}
assert.equal(followingDay("2026-12-31"), "2027-01-01");
assert.equal(followingDay("2027-02-29"), "");
const parkRides = find({ activity: "ebike", bikeAccess: "park" });
assert(parkRides.some(row => row.id === "pinilla-arrugados"));
assert(parkRides.some(row => row.id === "la-angelina-roja-11-mtb"));
assert(parkRides.every(row => row.bikeAccess.kind === "park"));
assert(!parkRides.some(row => row.id === "pinilla-las-melinas"));
// A new leg on a later day can follow the same road. The GPX still needs both traversals.
{
  const alma = byId.get("turrucares-alma-camp");
  const options = { campSleep: "tent", campFamily: "1", campGuests: "4", campNights: "1", campAges: "5, 11", driveMax: "30" };
  const halfHour = find({ driveMax: "30" });
  assert(halfHour.length && halfHour.every(item => item.drive?.lindora?.minutes <= 30));
  assert(halfHour.some(item => item.id === alma.id));
  assert(!halfHour.some(item => item.id === "barva-adventure-4x4-camp"));
  assert(find({ driveMax: "60" }).some(item => item.id === "barva-adventure-4x4-camp"));
  const fromCity = find({ driveMax: "30", origin: "sanJose" });
  assert(fromCity.length && fromCity.every(item => item.drive?.sanJose?.minutes <= 30));
  assert(!fromCity.some(item => item.id === alma.id));
  const pitches = pitchRows(find(options), weekendCriteria(new URLSearchParams(options)), atlas.sources);
  const family = pitches.find(item => item.record === alma || item.record.id === alma.id);
  assert(family && family.ageSource);
  assert.match(family.estimate, /17\s*000 ₡/);
  assert.equal(family.pitch.fire, "permitted");
  assert(!find({ ...options, campSleep: "roof" }).some(row => row.id === alma.id));
  assert(!find({ ...options, campFire: "private" }).some(row => row.id === alma.id));
  assert(alma.outings.some(link => link.id === "la-garita-rescate-sanctuary-trails" && link.minutes === 17));
  assert(alma.campTrips.includes("lindora-alma-rescate-2"));
  assert(find({ scheduled: "1", date: "2026-12-18" }).some(row => row.id === "miramar-mirador-viernes"));
  assert(!find({ scheduled: "1", date: "2026-12-25" }).some(row => row.id === "miramar-mirador-viernes"));
  const coastal = byId.get("lindora-nicoya-san-juanillo-cabuya-10");
  const detour = byId.get("junquillal-garza-via-nicoya");
  const camps = new Set(coastal.stages.flatMap(day => day.stops).filter(id => byId.get(id).campsite));
  assert.equal(camps.size, 6);
  for (const id of camps) assert(byId.get(id).campsite.pitches.some(p => p.sleep.includes("roof") && p.roofEvidence), id);
  const pointsFor = stage => stage.segments.flatMap(id => atlas.lines[id].points);
  const day3 = pointsFor(coastal.stages[2]);
  const bypass = pointsFor(detour.stages[0]);
  assert.deepEqual([bypass[0], bypass.at(-1)], [day3[0], day3.at(-1)]);
  assert(day3.includes("ostional-village-road") && !bypass.includes("ostional-village-road"));
  const original = atlas.social.additionalPosts.find(post => post.url.includes("/DfU7OQwq5NI/"));
  assert(original.places.includes(coastal.id) && original.places.includes("coco-san-juanillo-cabuya-loop-9"));
  for (const [id, count] of Object.entries({
    "lindora-rescate-alma-1": 3, "lindora-alma-rescate-2": 3,
    "lindora-alma-prados-2": 3, "lindora-guapiles-alemana-1": 2,
    "lindora-miramar-pura-vista-2": 3, "lindora-nicoya-san-juanillo-cabuya-10": 23,
    "coco-san-juanillo-cabuya-loop-9": 17, "junquillal-garza-via-nicoya": 2,
  })) {
    const row = byId.get(id);
    const line = atlas.lines[row.dossier.line];
    assert.deepEqual(row.stages.flatMap(day => day.segments), line.stages, id);
    const pieces = line.stages.map(key => atlas.lines[key]);
    for (let i = 1; i < pieces.length; i++) assert.equal(pieces[i - 1].points.at(-1), pieces[i].points[0], id);
    assert.equal(pieces.filter(piece => piece.water).length, row === coastal ? 1 : 0, id);
    const xml = createGpx(row.title, [{ title: row.title, stops: row.dossier.stops, line }], atlas);
    assert.equal((xml.match(/<trk>/g) || []).length, count, id);
    assert.equal((xml.match(/<wpt /g) || []).length, row.dossier.stops.length, id);
  }
}
assert.equal(byId.get("pinilla-las-melinas").distance, 1.2);
assert.equal(byId.get("pinilla-afternoon-delight").dossier.profile.gain, 224);
assert.equal(byId.get("catalinas-emtb-12").bikeAccess.kind, "restricted");
assert(!byId.get("catalinas-emtb-12").activities.includes("ebike"));
assert.equal(byId.get("liberia-catalinas-tropical-emtb-8").bikeAccess.stage, 6);
for (const row of records) {
  if (row.activities.includes("ebike")) assert(row.bikeAccess?.sources.length && row.bikeAccess.notes, row.id);
  if (row.outings) assert(row.outings.every(link => byId.get(link.id).bikeAccess?.kind !== "service"), row.id);
  const videos = new Set((row.dossier.videos || []).map(id => atlas.sources[id].url));
  for (const id of row.dossier.galleries || []) {
    assert(atlas.sources[id].postFormat !== "video" && !videos.has(atlas.sources[id].url), id);
  }
}
for (const item of atlas.social.postIndex) {
  assert(["video", "photo", "carousel", "post"].includes(item.format));
  if (item.source && item.format !== "post") assert.equal(atlas.sources[item.source].postFormat, item.format);
}
const rainyCamp = byId.get("alouatta-cahuita-roof");
const fallbackPlaces = (filters, camp = rainyCamp, lookup = byId) =>
  matchingLodging(camp, lookup, weekendCriteria(new URLSearchParams(filters))).map(link => link.id);
assert(find({ campSleep: "roof", lodgingMax: 30 }).includes(rainyCamp));
assert(!find({ campSleep: "roof", lodgingMax: 15 }).includes(rainyCamp));
assert.equal(find({ lodgingMax: 99 }).length, records.length);
assert(fallbackPlaces({ lodgingMax: 30 }).includes("negra-banana-azul-16"));
assert(!fallbackPlaces({ lodgingMax: 30, audience: "family-mid" }).includes("negra-banana-azul-16"));
assert(fallbackPlaces({ lodgingMax: 30, audience: "family-mid" }).includes("cocles-aguas-claras-family"));
assert(!fallbackPlaces({}, { ...rainyCamp, dossier: { accessNotice: { status: "closed" } } }).length);
assert(!fallbackPlaces({}, rainyCamp, new Map()).length);
for (const camp of records.filter(row => row.nearbyLodging)) {
  assert(camp.campsite && camp.drive.lindora.point);
  const ids = new Set();
  let previous = 0;
  for (const road of camp.nearbyLodging) {
    const stay = byId.get(road.id);
    assert(!ids.has(stay.id) && stay.sleep.includes("lodge") && stay.access.includes("car"));
    assert(stay.dossier.stops.some(stop => stop.point === road.point));
    assert(stay.dossier.contacts.length && !stay.dossier.accessNotice && !camp.dossier.accessNotice);
    assert(road.minutes >= previous && road.minutes <= 45 && road.meters >= 100);
    assert(road.source in atlas.sources && /^\d{4}-\d{2}-\d{2}$/.test(road.checked));
    previous = road.minutes;
    ids.add(stay.id);
  }
}
for (const [id, days] of [["lindora-higueron-belmar-savia-3", 3], ["lindora-cahuita-chiquita-kayak-4", 4]]) {
  const route = byId.get(id);
  assert.equal(route.stages.length, days);
  assert(route.sleep.includes("roof") && route.sleep.includes("lodge"));
  assert.equal(atlas.lines[route.dossier.line].stages.length, days);
}
const onlyParks = { campSleep: "roof", outing: "emtb", outingMax: 30, outingBike: "park" };
assert(find(onlyParks).some(row => row.id === "avellanas-camp"));
assert(!find(onlyParks).some(row => row.id === "retos-irazu"));
assert(find({ ...onlyParks, outingMax: 60, outingMinKm: 10, outingMaxKm: 12 }).some(row => row.id === "retos-irazu"));
assert(!find({ ...onlyParks, outingMinKm: 18 }).some(row => row.id === "avellanas-camp"));
assert(!find({ campFire: "private", campSleep: "roof" }).some(row => row.id === "sarchi-dreamcatcher-bus"));
assert.equal(byId.get("lindora-sarchi-bus-kientzler-2").stages.length, 2);
const fromCamp = find({ campSleep: "roof", campFire: "allowed", driveMax: 120, outing: "ebike", outingMax: 30 });
assert(fromCamp.some(row => row.id === "retos-irazu"));
assert(!fromCamp.some(row => row.id === "poas-caprina-roof-camp"));
const irazuCamp = byId.get("retos-irazu");
const matchTrail = params => matchingOutings(irazuCamp, byId, outingCriteria(new URLSearchParams(params)));
assert(matchTrail({ outing: "hiking", outingMinKm: 7, outingMaxKm: 8, outingMax: 15 })
  .some(link => link.id === "prusia-el-roble-loop-75"));
assert(!matchTrail({ outing: "ebike", outingMax: 15 }).length);
assert(!matchTrail({ outing: "hiking", outingMinKm: 50, outingMax: 15 }).length);
const emtbSites = find({ campSleep: "roof", outing: "emtb", outingMax: 30 });
assert(emtbSites.length > 0 && emtbSites.length < find({ campSleep: "roof", outing: "ebike", outingMax: 30 }).length);
for (const site of emtbSites) {
  const matched = matchingOutings(site, byId, outingCriteria(new URLSearchParams("outing=emtb&outingMax=30")));
  assert(matched.length && matched.every(item => item.minutes <= 30 &&
    ["mtb", "ebike"].every(tag => byId.get(item.id).activities.includes(tag))));
}
const gardens = byId.get("arenal-nayara-gardens-family");
const springs = byId.get("arenal-nayara-springs-adults");
assert(gardens.audience.includes("family-small") && !springs.audience.some(a => ["family-small", "family-mid", "family-teen"].includes(a)));
assert(!byId.get("fortuna-amor-arenal-trails").audience.includes("family-mid"));
assert.equal(byId.get("jaco-best-western-day-pass").days, 1);
for (const place of [gardens, springs, byId.get("fortuna-amor-arenal-trails"), byId.get("jaco-best-western-day-pass")]) {
  assert(place.dossier.videos.length && place.dossier.contacts.length && place.drive.lindora.minutes);
  assert(atlas.social.postIndex.some(post => post.places.includes(place.id) && post.hasText));
}
const testRoad = matchTrail({})[0];
const sampleStop = byId.get(testRoad.id);
const closedOnSaturday = new Map([[testRoad.id, { ...sampleStop, schedule: { weekdays: [5] } }]]);
assert(!matchingOutings(irazuCamp, closedOnSaturday, outingCriteria(new URLSearchParams("date=2026-12-18"))).length);
assert(matchingOutings(irazuCamp, closedOnSaturday, outingCriteria(new URLSearchParams("date=2026-12-17"))).length);
for (const camp of records.filter(r => r.outings)) {
  assert(camp.campsite && !camp.dossier.accessNotice);
  let last = 0;
  for (const item of camp.outings) {
    const target = byId.get(item.id);
    assert(Number.isInteger(item.minutes) && item.minutes >= last && item.minutes <= 60);
    assert(target.dossier.stops.some(s => s.point === item.point) && !target.dossier.accessNotice);
    assert(atlas.sources[item.source]?.kind === "map" && item.checked);
    last = item.minutes;
  }
}
const troja = find({ activity: "hiking", kmMin: 15, kmMax: 20, driveMax: 120, q: "La Troja" });
assert.deepEqual(troja.map(row => row.id), ["acosta-troja-crestones-15"]);
assert(!troja[0].dossier.track && !troja[0].dossier.line);
assert(find({ q: "Troja", gainMin: 550 }).some(row => row.id === "acosta-crestones-cueva-6"));
const ferry = find({ country: "ni", region: "ometepe", activity: "boat" })
  .find(row => row.id === "ometepe-san-jorge-ferry");
assert(ferry && decodeURIComponent(mapsLink(ferry)).endsWith("Nicaragua"));
assert(atlas.lines[ferry.dossier.line].coords.length > 5);
const bocasRides = find({ country: "pa", region: "bocas", activity: "ebike", detail: "line" });
for (const id of ["bocas-colon-paunch-bluff-ebike", "bocas-colon-drago-ebike"]) {
  const ride = bocasRides.find(row => row.id === id);
  assert(ride?.distance >= 20 && ride.dossier.stops.length >= 3, id);
}
for (const id of ["sixaola-bocas-family-3", "sixaola-bocas-colon-bastimentos-family-5"]) {
  const trip = find({ country: "pa", region: "bocas", activity: "border" }, "expeditions").find(row => row.id === id);
  assert(trip?.stages.every(day => day.stops.length >= 2), id);
  const tripLine = atlas.lines[trip.dossier.line];
  const landLegs = tripLine.stages.filter(leg => !atlas.lines[leg].water);
  const tripGpx = createGpx(trip.title, [{ title: trip.title, line: tripLine, stops: trip.dossier.stops }], atlas);
  assert(tripLine.stages.includes("bocas-lancha-osm"), id);
  assert.equal((tripGpx.match(/<trkseg>/g) || []).length, landLegs.length, id);
  assert.equal((tripGpx.match(/<wpt /g) || []).length, trip.dossier.stops.length, id);
}
const carFerry = records.find(row => row.id === "bocas-almirante-isla-colon-car-ferry");
assert(carFerry.access.includes("4x4") && atlas.lines[carFerry.dossier.line].water);
assert(carFerry.dossier.stops.every(stop => stop.point.endsWith("-car")));
for (const [id, length] of [["tablillas-san-carlos-river-4", "five"], ["tablillas-solentiname-el-castillo-7", "seven"]]) {
  const expedition = find({ country: "ni", region: "rio-san-juan", duration: length, activity: "border" }, "expeditions")
    .find(row => row.id === id);
  assert(expedition?.stages.every(day => day.stops.length > 0), id);
  const route = atlas.lines[expedition.dossier.line];
  const legs = route.stages.map(leg => atlas.lines[leg]);
  assert(legs.some(leg => leg.water) && legs.some(leg => !leg.water), id);
  const gpx = createGpx(expedition.title, [{ title: expedition.title, line: route, stops: expedition.dossier.stops }], atlas);
  assert.equal((gpx.match(/<trkseg>/g) || []).length, legs.filter(leg => !leg.water).length);
  assert.equal((gpx.match(/<wpt /g) || []).length, expedition.dossier.stops.length);
}
const lakeBoat = records.find(row => row.id === "rio-san-juan-san-carlos-solentiname-lancha");
assert(lakeBoat.dossier.stops.length === 3 && !lakeBoat.dossier.line);
const sanJuanPaddle = find({ country: "ni", region: "rio-san-juan", duration: "five", activity: "kayak" }, "expeditions")
  .find(row => row.id === "rio-san-juan-caribbean-guided-kayak-5");
assert(sanJuanPaddle.dossier.accessNotice && sanJuanPaddle.dossier.stops.length >= 4);
assert(!sanJuanPaddle.activities.includes("own-craft"));
assert(find({ activity: "own-craft", detail: "map" }).some(row => row.id === "pacuare-own-craft"));
assert.equal(find({ region: "caribbean" }, "saved", new Set(["sabana-oka"])).length, 0);
assert.equal(find({}, "saved", new Set(["sabana-oka"])).length, 1);
assert.equal(find({ q: "очень-специфичное-отсутствующее-место" }).length, 0);
assert.equal(atlas.social.profiles?.length, 200);
assert.equal(new Set(atlas.social.profiles.map(row => row.url)).size, 200);
assert.equal(atlas.social.profiles.filter(row => row.platform === "Instagram").length, 100);
assert.equal(atlas.social.profiles.filter(row => row.platform === "Facebook").length, 100);
assert.equal(atlas.social.overview.instagramPosts,
  atlas.social.profiles.filter(row => row.platform === "Instagram").reduce((count, row) => count + row.posts, 0));
assert.equal(atlas.social.overview.facebookPosts,
  atlas.social.profiles.filter(row => row.platform === "Facebook").reduce((count, row) => count + row.posts, 0));
for (const platform of ["Instagram", "Facebook"]) {
  const profiles = atlas.social.profiles.filter(row => row.platform === platform);
  const expectedHost = platform === "Instagram" ? /instagram\.com$/ : /facebook\.com$/;
  profiles.forEach((row, index) => {
    assert.equal(row.rank, index + 1, row.name);
    assert(Number.isInteger(row.followers) && row.followers > 1000, row.name);
    assert(index === 0 || profiles[index - 1].followers >= row.followers, row.name);
    assert.match(row.countChecked, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(new URL(row.countSource).hostname, expectedHost);
    if (row.publisher) {
      assert(row.publisher.site in atlas.sources, row.name);
      assert(!row.publisher.archive || row.publisher.archive in atlas.sources, row.name);
      assert.match(row.publisher.checked, /^\d{4}-\d{2}-\d{2}$/);
    }
  });
}
const websites = publisherCards(atlas);
const wHotels = websites.get("https://www.instagram.com/wcostarica/");
assert(wHotels.some(place => place.id === "conchal-w-latitud-dinner"));
assert(!wHotels.some(place => place.id === "pinilla-jw-mansita"));
const properties = websites.get("https://www.facebook.com/BarceloSanJose");
assert(properties.some(place => place.id === "san-jose-barcelo-uruca"));
assert(!properties.some(place => place.id === "tambor-barcelo-family-shore"));
assert(websites.get("https://www.facebook.com/SecretsPapagayo").some(place => place.id === "arenilla-secrets-papagayo"));
const profilesWithSites = atlas.social.profiles.filter(row => row.publisher);
const publications = atlas.social.postIndex;
assert.equal(new Set(publications.map(post => post.url)).size, publications.length);
assert.equal(publications.filter(post => post.hasText).length, atlas.social.overview.apifyWithText);
assert.equal(atlas.social.overview.apifyChecked, atlas.social.profiles.length);
for (const post of publications) {
  assert(post.topics.every(id => Object.hasOwn(postTopics, id)), post.url);
  assert(post.places.every(id => known.has(id)), post.url);
  assert(!post.source || post.source in atlas.sources);
  assert(!("caption" in post || "text" in post || "inputUrl" in post));
}
assert.equal(atlas.social.overview.publisherLinks, profilesWithSites.length);
assert.equal(atlas.social.overview.publisherArchiveLinks, profilesWithSites.filter(row => row.publisher.archive).length);
assert(profilesWithSites.some(row => row.platform === "Instagram" && row.publisher.archive));
assert(profilesWithSites.some(row => row.platform === "Facebook" && row.publisher.archive));
// A nearby car park does not prove rooftop access. A network length is not a single hike.
assert(!byId.get("grecia-bosque-nino-panorama").campsite);
assert.equal(byId.get("grecia-bosque-nino-panorama").distance, 1.8);
assert(!byId.get("rivas-talamanca-reserve").distance);
assert.equal(byId.get("quepos-londres-planeta-sano").campsite.pitches.length, 3);
assert(byId.get("quepos-londres-planeta-sano").campsite.pitches.every(pitch => !pitch.sleep.includes("roof")));
assert.equal(byId.get("corcovado-san-pedrillo-boat-hike").distance, 7);
assert(byId.get("corcovado-san-pedrillo-boat-hike").dossier.stops.some(stop => stop.point === "osa-pedrillo-landing"));
assert(byId.get("eolicos-santa-ana-campfire").outings.some(entry => entry.id === "santa-ana-targua-natural"));
assert(byId.get("retos-irazu").outings.some(entry => entry.id === "cartago-red-rubies"));
assert(byId.get("selva-madre-rooftent-trout").outings.some(entry => entry.id === "copey-tierra-quetzales-4"));
assert(publications.some(post => post.coauthorOnly && post.places.includes("alajuela-adobe-sjo-family-car")));
assert(atlas.social.additionalPosts.some(post => post.places.includes("faith-glamp")));
const publisherReview = atlas.social.publisherReview;
assert.match(publisherReview.dayUtc, /^\d{4}-\d{2}-\d{2}$/);
assert(publisherReview.pagesRead >= 0 && publisherReview.pagesReadToDate >= publisherReview.pagesRead);
const readPageByArchive = new Map(Object.entries(publisherReview.guidePages));
for (const profile of atlas.social.profiles) {
  if (profile.publisher?.coverage?.pages) readPageByArchive.set(profile.publisher.archive, profile.publisher.coverage.pages);
}
const publicReadPages = [...readPageByArchive.values()].flat();
assert.equal(new Set(publicReadPages.map(page => page.url)).size, publisherReview.history ? publisherReview.pagesReadToDate : publisherReview.pagesRead);
const publicationKey = (platform, url) => {
  const parsed = new URL(url);
  const id = parsed.pathname === "/permalink.php"
    ? parsed.searchParams.get("story_fbid") : parsed.pathname.split("/").filter(Boolean).at(-1);
  assert(id, url);
  return `${platform}:${id}`;
};
const confirmedPostKeys = new Set(atlas.social.profiles.flatMap(row =>
  (row.postLinks || []).map(link => publicationKey(row.platform, atlas.sources[link.source].url))));
const joinedPosts = libraryPosts(atlas.social);
{
  const { publicAccess } = atlas.social.overview;
  const { profiles } = atlas.social;
  const count = name => joinedPosts.filter(collections[name][1]).length;
  assert.equal(count("readable"), publicAccess.texts);
  assert.equal(count("credited"), publicAccess.creditedPosts);
  assert.equal(count("noCaption") + count("readable"), publicAccess.posts);
  assert.equal(publicAccess.creditedProfiles, profiles.filter(p => p.access.credited).length);
  assert.equal(publicAccess.profiles, profiles.length);
  const allCsv = profileCsv(profiles, atlas.sources);
  const postByUrl = new Map(joinedPosts.map(p => [p.url, p]));
  for (const p of profiles) {
    assert(allCsv.includes(p.url));
    const { indexed, checked, texts, credited, example } = p.access;
    assert(credited <= texts && texts <= checked && checked <= indexed);
    if (credited) assert(postByUrl.get(example).access.credited.includes(p.url));
  }
  for (const p of joinedPosts) {
    if (!p.access) continue;
    assert(accessLabel(p));
    assert(p.access.credited.every(url => p.profiles.includes(url)));
    assert(p.access.topics.every(topic => combinedTopics(p).includes(topic)));
    assert(!p.access.credited.length || p.access.status === "read");
  }
}
{
  const samy = joinedPosts.find(post => post.source === "ig-samyleaves-two-coasts");
  const submitted = "https://www.instagram.com/reel/Dg2FkCoMGdm/?utm_source=test";
  assert.equal(postQuery(submitted), "Dg2FkCoMGdm");
  assert.equal(postQuery("https://instagram.com/samyleaves/p/Dg2FkCoMGdm/"), postQuery(submitted));
  assert.equal(postQuery("playa "), "playa ");
  assert(samy.url.includes(postQuery(submitted)) && samy.hasText === null && !samy.directChecked);
  assert.equal(samy.profiles.length, 0);
  assert(samy.access && accessLabel(samy).includes("вне рейтинга"));
  const lakeTrip = byId.get("lindora-arenal-monteverde-roof-8");
  assert.equal(lakeTrip.stages.length, 8);
  assert.equal(atlas.lines[lakeTrip.dossier.line].stages.length, 16);
  assert.equal(lakeTrip.dossier.stops.length, 13);
  const lakeStop = "el-fosforo-aws-office";
  assert(lakeTrip.stages[2].points.includes(lakeStop));
  assert(lakeTrip.dossier.photos.length && lakeTrip.dossier.videos.length);
  for (const key of ["arenal-fosforo-guided-shore", "arenal-fosforo-guapote-fishing",
    "arenal-fosforo-deck-sup", "arenal-fosforo-sup-kayak-rental", "arenal-fosforo-wakeboard-tube",
    "arenal-fosforo-pontoon-private"]) {
    const lake = byId.get(key);
    assert.equal(lake.drive.lindora.point, lakeStop);
    assert(lake.dossier.photos.length && lake.dossier.videos.length && lake.dossier.contacts.length);
    assert(byId.get("arenal-laureles-rooftent-termales").outings.some(x => x.id === key));
  }
  assert(matchesAuthor(samy, "@samyleaves", "", new Map()));
  assert(!matchesAuthor(samy, "samyleaves", "https://www.instagram.com/example/", new Map()));
  assert(postCsv([samy], atlas, "https://example.org/atlas/").includes(samy.externalAuthor.url));
  const family = "lindora-samy-family-coasts-14";
  const full = "samy-costa-rica-two-coasts-15";
  const roof = "lindora-samy-roof-coasts-14";
  assert.deepEqual(samy.places, [family, roof, full]);
  assert.equal(find({ q: "samyleaves", region: "caribbean" }, "expeditions").length, 3);
  const roofTrip = byId.get(roof);
  assert.deepEqual(roofTrip.sleep, ["roof", "lodge"]);
  const campDays = roofTrip.stages.slice(0, -1).map(stage =>
    stage.stops.filter(id => byId.get(id).campsite?.pitches.some(p =>
      p.sleep.includes("roof") && ["host", "guide"].includes(p.roofEvidence?.kind))));
  assert.deepEqual(campDays.map(day => day.length), [1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1]);
  assert.equal(new Set(campDays.flat()).size, 5);
  assert(roofTrip.stages.slice(7, 10).every(stage => stage.stops.some(id => byId.get(id).sleep.includes("lodge"))));
  assert(roofTrip.stages[7].points.includes("diquis-finca-6-museum"));
  for (const [id, count, marks, day, roadCount] of [
    [family, 14, 22, 9, 11], [full, 15, 26, 11, 14], [roof, 14, 19, 9, 16]
  ]) {
    const trip = byId.get(id);
    const route = atlas.lines[trip.dossier.line];
    assert.equal(trip.stages.length, count);
    assert.equal(trip.dossier.stops.length, marks);
    assert.deepEqual(trip.stages.flatMap(s => s.segments), route.stages);
    const boat = trip.stages[day - 1];
    assert.deepEqual(boat.points, ["sierpe-ferry", "osa-pedrillo-landing"]);
    assert.equal(boat.segments.length, 0);
    assert.equal(route.stages.filter(k => atlas.lines[k].water).length, 2);
    const road = route.stages.filter(k => !atlas.lines[k].water);
    assert.equal(road.length, roadCount);
    const east = id === roof ? -82.68 : -82.72;
    assert(road.every(k => atlas.lines[k].coords.every(([lat, lon]) => lat >= 8.79 && lon <= east)));
    if (id === roof) {
      const sections = route.stages.map(k => atlas.lines[k].points);
      assert.equal(sections[0][0], "lindora-public-start");
      assert.equal(sections.at(-1).at(-1), "lindora-public-start");
      sections.slice(1).forEach((section, i) => assert.equal(sections[i].at(-1), section[0]));
    }
    assert.equal(trip.stages[day].segments.length, id === full ? 2 : 1);
    const xml = createGpx(trip.title, [{ title: trip.title, line: route, stops: trip.dossier.stops }], atlas);
    assert.equal((xml.match(/<trkseg>/g) || []).length, roadCount);
    assert.equal((xml.match(/<wpt /g) || []).length, marks);
  }
}
const allPostKeys = new Set(joinedPosts.map(post => publicationKey(post.platform, post.url)));
assert.equal(joinedPosts.length, allPostKeys.size);
assert.deepEqual(new Set(joinedPosts.filter(collections.direct[1]).map(post => publicationKey(post.platform, post.url))), confirmedPostKeys);
assert.equal(joinedPosts.filter(collections.apify[1]).length, publications.length);
for (const post of joinedPosts) {
  assert(post.profiles.every(url => atlas.social.profiles.some(p => p.url === url && p.platform === post.platform)));
  assert(post.hasText === null || typeof post.hasText === "boolean");
  assert(!post.registryPublished || post.registryPublished !== post.published && post.directChecked >= post.registryPublished);
  if (post.hasText !== null) continue;
  assert.equal(atlas.sources[post.source].url, post.url);
  assert.equal(Boolean(post.directChecked), Boolean(post.profiles.length));
  assert(!post.published || post.directChecked >= post.published);
  assert(post.places.every(id => known.has(id)));
  assert(post.topics.every(key => Object.hasOwn(postTopics, key)));
  assert(!("caption" in post || "text" in post || "inputUrl" in post));
}
const fullPostCsv = postCsv(joinedPosts, atlas, "https://example.org/atlas/");
assert.equal(fullPostCsv.trim().split("\r\n").length, joinedPosts.length + 1);
assert(fullPostCsv.includes("https://example.org/atlas/#place/"));
assert(fullPostCsv.includes("Нет данных Apify"));
{
  const mentions = joinedPosts.filter(collections.embedded[1]);
  assert(mentions.length >= 47);
  assert(mentions.some(post => post.places.includes("turrialba-las-colinas-chitaria")));
  for (const post of mentions) {
    const publisher = atlas.sources[post.embedded.publisher];
    assert(publisher && post.places.length);
    assert.match(post.embedded.checked, /^\d{4}-\d{2}-\d{2}$/);
    const row = postCsv([post], atlas, "https://example.org/atlas/");
    assert(row.includes(publisher.url) && row.includes(post.embedded.checked));
  }
}
{
  const ideas = joinedPosts.filter(post => post.inspiration);
  assert(ideas.length >= 2);
  for (const { places, inspiration } of ideas) {
    assert.equal(places.length, 0);
    assert.equal(byId.get(inspiration.id).kind, "trip");
    assert(fullPostCsv.includes(inspiration.note));
  }
  for (const [id, days] of Object.entries({
    "lindora-abangares-colina-2": 2, "lindora-uvita-colonia-3": 3, "lindora-herradura-tricombo-3": 3,
    "lindora-bijagual-herradura-4": 4, "lindora-cocos-islita-5": 5,
  })) {
    const trip = byId.get(id);
    assert.equal(trip.stages.length, days);
    const line = atlas.lines[trip.dossier.line];
    assert.deepEqual(line.stages, trip.stages.flatMap(day => day.segments));
    assert(line.stages.every(segment => atlas.lines[segment].coords.length > 1));
    assert(trip.stages.every(day => day.stops.length && day.points.length && day.sources.length));
  }
  for (const id of ["colina-goldmine-abangares-camping", "uvita-descanso-colonia-camping", "sardinal-ojoche-camping"]) {
    const camp = byId.get(id);
    assert(camp.outings.length && camp.drive.lindora && camp.drive.sanJose);
    assert(camp.campsite.pitches.every(p => p.sleep.includes("tent") && !p.sleep.includes("roof") && p.fire === "unknown"));
  }
  for (const [source, id] of [["field-dec12m-null1", "nosara-surf-simply-week"], ["field-dec12m-null16", "chirripo"]]) {
    const recovered = atlas.social.postIndex.find(p => p.source === source);
    assert(!recovered.hasText && recovered.directChecked && recovered.places.includes(id));
  }
}
const pendingPostKeys = publisherReview.nativeCandidates.map(row => publicationKey(row.platform, row.url));
assert.equal(new Set(pendingPostKeys).size, pendingPostKeys.length);
assert(pendingPostKeys.every(key => !confirmedPostKeys.has(key)));
assert(publisherReview.nativeCandidates.every(row => ["Instagram", "Facebook"].includes(row.platform) &&
  row.title && row.checked <= publisherReview.dayUtc && new URL(row.article).protocol === "https:"));
if (publisherReview.history) {
  assert.equal(publicReadPages.filter(page => page.readThisRun).length, publisherReview.pagesRead);
  assert(publicReadPages.every(page => /^\d{4}-\d{2}-\d{2}$/.test(page.checked)));
}
const coveredPublishers = profilesWithSites.filter(row => row.publisher.coverage);
assert(coveredPublishers.some(row => row.platform === "Facebook"));
for (const row of coveredPublishers) {
  const { read, indexed, pages } = row.publisher.coverage;
  const currentArchive = Number.isInteger(read) && Number.isInteger(indexed) && 0 <= read && read <= indexed;
  const pastArchive = publisherReview.history && read === null && indexed === null && pages?.length;
  assert(currentArchive || pastArchive, row.name);
  assert(row.publisher.archive in atlas.sources, row.name);
}
const facebookLinks = atlas.social.profiles.filter(row => row.platform === "Facebook").flatMap(row => row.postLinks || []);
assert.equal(facebookLinks.length, atlas.social.overview.facebookPosts);
assert.equal(records.filter(row => row.posts?.length).length, atlas.social.overview.placesWithPostLinks);
assert.equal(new Set(facebookLinks.map(link => atlas.sources[link.source].url)).size, facebookLinks.length);
const instagramWithOriginals = atlas.social.profiles.filter(row => row.platform === "Instagram" && row.postLinks?.length);
const instagramLinks = instagramWithOriginals.flatMap(row => row.postLinks);
const instagramCodes = instagramLinks.map(link => {
  assert.match(link.checked, /^\d{4}-\d{2}-\d{2}$/);
  const post = new URL(atlas.sources[link.source].url);
  assert.equal(post.hostname, "www.instagram.com");
  return post.pathname.split("/").filter(Boolean).at(-1);
});
assert.equal(instagramLinks.length, atlas.social.overview.instagramOpenedPosts);
assert.equal(new Set(instagramCodes).size, instagramLinks.length);
assert.equal(instagramWithOriginals.length, atlas.social.overview.instagramWithOpenedPosts);
assert.equal(atlas.social.overview.instagramWithMultipleOpenedPosts,
  instagramWithOriginals.filter(row => row.postLinks.length > 1).length);
for (const row of instagramWithOriginals) {
  const dates = row.postLinks.flatMap(link => link.published ? [link.published] : []).sort();
  if (dates.length) assert.deepEqual(row.postPeriod, { first: dates[0], last: dates.at(-1) }, row.name);
}
const checkedFeeds = atlas.social.profiles.flatMap(row => row.liveCheck ? [row.liveCheck] : []);
assert.equal(atlas.social.overview.browserChecks, checkedFeeds.length);
assert.equal(atlas.social.overview.visibleBrowserFeeds, checkedFeeds.filter(receipt => receipt.status === "feed-visible").length);
for (const receipt of checkedFeeds) {
  assert.match(receipt.checked, /^\d{4}-\d{2}-\d{2}$/);
  assert(["feed-visible", "grid-visible", "profile-only", "login-required"].includes(receipt.status));
  assert(receipt.detail.trim());
}
const copiedProfiles = atlas.social.profiles.filter(row => row.copySample);
assert.equal(atlas.social.overview.facebookWithCopies, copiedProfiles.length);
assert.equal(atlas.social.overview.facebookCopiedPosts, copiedProfiles.reduce((sum, row) => sum + row.copySample.count, 0));
for (const row of copiedProfiles) {
  const { source, count, first, last, checked, items } = row.copySample;
  assert.equal(row.platform, "Facebook");
  assert(source in atlas.sources);
  assert(Number.isInteger(count) && count > 0 && first <= last && last <= checked);
  if (items) {
    assert.equal(items.length, count, row.name);
    assert.equal(items[0].published, last, row.name);
    assert.equal(items.at(-1).published, first, row.name);
    assert(items.every(item => item.summary && (!item.record || known.has(item.record))), row.name);
  }
}
assert(atlas.social.overview.instagramUniquePosts <= atlas.social.overview.instagramPosts);
assert(find({ q: "Bajos del Toro", duration: "two", detail: "map" }, "expeditions").some(row => row.id === "bajos-toro-weekend"));
assert(find({ region: "nicoya", activity: "gravel", km: "hundred" }).some(row => row.id === "santa-teresa-nosara-gravel-101"));
assert(find({ region: "south", activity: "camping", transport: "noCar", duration: "three" }, "expeditions").some(row => row.id === "drake-rincon-3-no-car"));
assert(find({ region: "north", activity: "own-craft" }).some(row => row.id === "cote-own-kayak-packraft"));
assert(find({ region: "centralpac", activity: "rooftent", duration: "two" }).some(row => row.id === "bijagual-rooftent-visit"));
assert(find({ region: "mountains", activity: "summit", km: "thirty", duration: "three" }, "expeditions").some(row => row.id === "uran-herradura-camp-3"));
assert(find({ region: "mountains", activity: "summit", km: "fifty", duration: "five" }, "expeditions").some(row => row.id === "pila-kamuk-55-5"));
assert(find({ region: "caribbean", activity: "boat", transport: "noCar", duration: "three" }, "expeditions").some(row => row.id === "yorkin-bribri-canoe-3"));
assert(find({ region: "caribbean", activity: "own-craft" }).some(row => row.id === "cahuita-sunrise-kayak-atec"));
assert(find({ region: "north", activity: "rooftent", duration: "two", detail: "map" }).some(row => row.id === "cano-negro-poponjoche-rooftent"));
assert(find({ region: "central", activity: "ebike", duration: "seven", km: "long" }, "expeditions").some(row => row.id === "turrialba-full-ebike-7"));
assert(find({ region: "south", activity: "rooftent", transport: "4x4", duration: "three" }, "expeditions").some(row => row.id === "osa-two-camps-roof-3"));
const carateBike = find({ region: "south", activity: "gravel", duration: "two", detail: "line" }, "expeditions")
  .find(row => row.id === "puerto-jimenez-carate-gravel-mtb-2");
assert.equal(carateBike.distance, 84.8);
assert.equal(carateBike.dossier.track, "osa-carate-very-cycle-track-2015");
const preciosa = find({ region: "south", activity: "ebike", detail: "line" })
  .find(row => row.id === "puerto-jimenez-playa-preciosa-ebike");
assert.equal(preciosa.distance, 10.8);
assert.match(createGpx(preciosa.title, [{ title: preciosa.title, line: atlas.lines[preciosa.dossier.line],
  stops: preciosa.dossier.stops }], atlas), /<trkpt /);
{
  const familySurf = find({ activity: "surf", transport: "noCar", audience: "family-mid", duration: "five" }, "expeditions");
  const jaco = familySurf.find(route => route.id === "san-jose-jaco-carara-without-car-4");
  const samara = familySurf.find(route => route.id === "samara-hojancha-carrillo-without-car-5");
  assert(jaco?.access.includes("public") && jaco.access.includes("transfer"));
  assert(samara?.access.includes("transfer") && !samara.access.includes("public"));
  for (const [route, length] of [[jaco, 4], [samara, 5]]) {
    assert.equal(route.stages.length, length);
    assert.equal(route.dossier.connectStops, false);
    for (const day of route.stages) {
      assert(day.sources.length && day.stops.length && day.points.length);
      assert(day.points.every(point => route.dossier.stops.some(stop => stop.point === point)));
    }
  }
  assert(jaco.stages[2].points.includes("carara-reception"));
  assert(samara.stages[2].points.includes("hojancha-cafe-diria"));
  const posts = atlas.social.postIndex;
  const regionOnly = posts.find(post => post.source === "ig-central-pacific-families-dec14");
  assert.equal(regionOnly.inspiration.id, jaco.id);
  assert.equal(regionOnly.places.length, 0);
  assert(posts.find(post => post.source === "fb-crocs-carara-dec11g").places.includes(jaco.id));
  assert(jaco.dossier.sections.some(section => section.sources.includes("fb-tarcoles-road-feb26")
    && section.sources.includes("mopt-tarcoles-reopening-sep26")));
}
const cativo = find({ region: "south", activity: "surf", transport: "noCar", detail: "line" }, "expeditions")
  .find(row => row.id === "playa-cativo-golfo-dulce-matapalo-4");
assert.equal(cativo.stages.length, 4);
assert.deepEqual(atlas.lines[cativo.dossier.line].points, ["puerto-jimenez-port", "pan-dulce-osa-shore"]);
const sirenaFlight = find({ region: "south", activity: "scenic-flight", material: "video" })
  .find(row => row.id === "corcovado-sirena-helicopter-hike");
assert(!sirenaFlight.dossier.line && !sirenaFlight.dossier.connectStops);
const gulfExpedition = find({ region: "south", activity: "kayak", duration: "long" }, "expeditions")
  .find(row => row.id === "golfo-dulce-sea-kayak-lodge-expedition-8");
assert.equal(gulfExpedition.stages.length, 8);
assert.deepEqual(gulfExpedition.stages[5].points, ["osa-playa-blanca-coast", "golfo-dulce-mogos-sector", "golfo-dulce-rincon-sector"]);
assert(!gulfExpedition.dossier.line && !gulfExpedition.dossier.connectStops);
const privateMarinas = find({ region: "south", activity: "own-craft", detail: "map" })
  .find(row => row.id === "golfito-private-boat-marinas");
assert.equal(privateMarinas.dossier.stops.length, 3);
assert(!privateMarinas.activities.some(tag => tag === "sup" || tag === "kayak"));
const poceron = records.find(row => row.id === "providencia-poceron-calle-la-piedra");
const poceronLong = find({ region: "mountains", activity: "hiking", km: "thirty", detail: "track" })
  .find(row => row.id === "dota-quebrada-arroyo-poceron-26");
assert(poceron.distance < 0.2 && poceronLong.distance === 26.3);
assert.equal(poceronLong.dossier.accessNotice.title, "Проход по согласованию");
const dotaWaterfallTrip = find({ region: "mountains", activity: "glamping", duration: "two", detail: "line" }, "expeditions")
  .find(row => row.id === "dota-coffee-poceron-glamping-2");
assert(dotaWaterfallTrip.stages[1].stops.includes(poceron.id));
assert.equal(atlas.lines[dotaWaterfallTrip.dossier.line].stages.length, 2);
const elIndio = records.find(row => row.id === "mastatal-salto-el-indio-7");
assert(elIndio.dossier.accessNotice.sources.includes("mastatal-siempre-verde-lodge-operator"));
assert(!elIndio.dossier.line && elIndio.dossier.stops.every(stop => stop.point === "mastatal-siempre-verde-meeting"));
const kura = records.find(row => row.id === "uvita-kura-adults-forest-bay");
assert(kura.access.includes("4x4") && !kura.audience.includes("family-small"));
assert(kura.dossier.videos.includes("ig-kura-sunset-reel-original"));
for (const handle of ["hotelmakanda", "kuracostarica"]) {
  const profile = atlas.social.profiles.find(row => row.url === `https://www.instagram.com/${handle}/`);
  assert(profile.postLinks.length && profile.postLinks.every(post => atlas.sources[post.source].url.includes(`/${handle}/`)));
}
const farm = records.find(row => row.id === "monteverde-finca-madre-tierra");
assert(farm.posts?.some(post => post.url === "https://www.instagram.com/p/DfmxPxDFybR/"));
assert(find({ activity: "utv", material: "gallery", detail: "map" }).some(row => row.id === "herradura-bijagual-buggy-4"));
assert(find({ activity: "scenic-flight", material: "video" }).some(row => row.id === "cobano-autogyro-nicoya"));
assert(!find({ activity: "campfire", sleep: "roof" }).some(row => row.id === "la-central-rooftop-camp"));
assert(find({ activity: "campfire", roofProof: "vehicle" }).some(row => row.id === "la-central-rooftop-camp"));
assert(!find({ activity: "rooftent" }).some(row => row.id === "barva-adventure-4x4-camp"));
assert(find({ q: "Avellanas Soul", material: "report" }).some(row => row.reportSources.includes("avellanas-surf-community-recs")));
assert(find({ q: "Ruta del Quetzal", activity: "offroad" }).some(row => row.dossier.connectStops === false));
const rioCuarto = records.find(row => row.id === "laguna-rio-cuarto-paddle");
assert(rioCuarto.dossier.accessNotice.sources.includes("rio-cuarto-repretel-closed-gate"));
assert(!find({ activity: "kayak" }).includes(rioCuarto));
assert(!find({ activity: "sup" }).includes(rioCuarto));
const rioCuartoWeekend = records.find(row => row.id === "rio-cuarto-hule-2");
assert.equal(atlas.lines[rioCuartoWeekend.dossier.line].stages.length, 4);
assert(rioCuartoWeekend.stages.some(stage => stage.stops.includes("rio-cuarto-manantiales-falls-35")));
console.log(`Validated ${records.length} entries, ${Object.keys(atlas.sources).length} indexed sources and 200 profiles.`);
