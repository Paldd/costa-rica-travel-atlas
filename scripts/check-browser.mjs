import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)(process.env.ATLAS_PLAYWRIGHT || "playwright");
const base = new URL(process.env.ATLAS_BASE_URL || "https://paldd.github.io/costa-rica-travel-atlas/");
const revision = process.env.ATLAS_REVISION || process.env.GITHUB_SHA;
assert.match(revision, /^[a-f0-9]{40}$/);

async function fetchReleaseFile(file) {
  const url = new URL(file, base);
  url.searchParams.set("revision", revision);
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  assert(response.ok, url.href);
  return response.json();
}

const release = await fetchReleaseFile("release.json");
assert.equal(release.source_commit, revision);
const atlas = await fetchReleaseFile("atlas.json");
const records = new Map(atlas.records.map(record => [record.id, record]));

async function checkViewport(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    isMobile: width < 500,
    hasTouch: width < 500,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error" && !message.text().includes("net::ERR_FAILED")) errors.push(message.text());
  });
  page.on("response", response => {
    if (new URL(response.url()).origin === base.origin && response.status() >= 400) {
      errors.push(response.status() + " " + response.url());
    }
  });
  await page.route("**/*", route => {
    if (new URL(route.request().url()).origin === base.origin) return route.continue();
    return route.abort();
  });

  const open = fragment => {
    const url = new URL(base);
    url.searchParams.set("revision", revision);
    url.hash = fragment;
    return page.goto(url.href, { waitUntil: "domcontentloaded" });
  };
  const heading = record => page.getByRole("heading", { level: 1, name: record.title, exact: true }).waitFor();
  const checkWidth = async () => {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), page.url());
  };
  const capture = async (name, target) => {
    if (process.env.ATLAS_SNAPSHOT_DIR) {
      await target.screenshot({ path: `${process.env.ATLAS_SNAPSHOT_DIR}/${name}-${width}.png` });
    }
  };

  try {
    await open("catalog?region=central");
    for (const [name, id] of [["Финки на выходные", "finca-koki"], ["Автотуры по финкам", "poas-caprina-victoria-5"]]) {
      await page.getByRole("button", { name, exact: true }).click();
      await page.locator('.route-card a[href*="' + id + '"]').first().waitFor();
      assert.equal(await page.locator("#route-search").inputValue(), name);
      await checkWidth();
    }
    await open("catalog?region=central");
    const nameSearch = page.locator("#route-search");
    await nameSearch.fill("La Cayetana");
    const closed = page.locator(".closed-place");
    await closed.getByText(/Finca La Cayetana в Корисе закрыта/).waitFor();
    assert.match(await page.title(), /Коста-Рики/);
    assert(new URL(page.url()).hash.includes("Cayetana"));
    assert.equal(await page.locator("vite-error-overlay").count(), 0);
    assert.equal(await page.locator(".route-card").count(), 0);
    assert.equal(await closed.locator(".dossier-links a").count(), 3);
    await closed.locator('.dossier-links a[href*="yokocr.com/"]').waitFor();
    await checkWidth();
    await capture("closed-coris", closed);
    await page.getByRole("button", { name: "Убрать название из поиска" }).click();
    await page.locator(".route-card").first().waitFor();
    assert(new URL(page.url()).hash.includes("region=central"));
    assert.equal(await nameSearch.inputValue(), "");
    await nameSearch.fill("Кайетана");
    await closed.getByRole("link", { name: /Рио-Лоро/ }).click();
    await page.getByRole("heading", { level: 1, name: /Рио-Лоро/ }).waitFor();
    await checkWidth();

    await open("catalog?q=Cloudbridge&material=photo");
    const filtered = page.locator(".route-card").filter({
      has: page.locator('h3 a[href*="place/cloudbridge"]'),
    });
    await filtered.first().locator(".activity-nature").waitFor();
    await checkWidth();

    await open("place/lindora-grecia-miramar-monteverde-roof-5");
    const nearby = page.locator(".nearby-search");
    await nearby.getByLabel("Остановка").selectOption("santamaria-night-park");
    await nearby.getByLabel("Радиус").selectOption("5");
    await checkWidth();
    await capture("near-stop", nearby);
    await nearby.getByRole("link", { name: "Найти рядом" }).click();
    await page.locator(".nearby-distance").first().waitFor();
    await page.getByRole("button", { name: "Палатка на крыше", exact: true }).click();
    await page.locator('.route-card h3 a[href*="place/monteverde-santamaria-night-rooftent"]').waitFor();
    assert.match(page.url(), /point=santamaria-night-park/);
    await checkWidth();
    await page.locator(".view-toggle").getByRole("button", { name: "Карта", exact: true }).click();
    await page.locator('.leaflet-overlay-pane path[stroke-dasharray="6 5"]').first().waitFor({ state: "attached" });
    await nearby.getByRole("button", { name: "Убрать радиус" }).click();
    await nearby.waitFor({ state: "detached" });
    assert(!page.url().includes("near="));
    assert.match(page.url(), /campSleep=roof/);
    await open("catalog?campSleep=roof&q=Alouatta");
    const lodgingFilter = page.getByRole("combobox", { name: "Запасной ночлег" });
    await lodgingFilter.selectOption("30");
    const lodgingCard = page.locator(".route-card").filter({ has: page.locator('h3 a[href*="alouatta-cahuita-roof"]') });
    await lodgingCard.locator(".lodging-preview").waitFor();
    assert.match(page.url(), /lodgingMax=30/);
    await checkWidth();
    await lodgingCard.locator("h3 a").first().click();
    const lodging = page.locator(".lodging-options");
    await lodging.getByRole("button", { name: /Другие варианты/ }).click();
    await lodging.locator('a[href*="cocles-aguas-claras-family"]').waitFor();
    assert.equal(await lodging.locator('a[href*="/maps/dir/"]').count(), await lodging.locator("li").count());
    await checkWidth();
    await lodging.getByRole("button", { name: "Свернуть список" }).click();
    await lodging.locator("li").nth(2).waitFor({ state: "detached" });
    assert.equal(await lodging.locator("li").count(), 2);
    await open("place/higueron-roof?campSleep=roof&lodgingMax=15");
    await lodging.locator('a[href*="monteverde-belmar-birds"]').waitFor();
    await checkWidth();
    await capture("camp-lodging", lodging);
    await lodging.locator('a[href*="monteverde-belmar-birds"]').click();
    await heading(records.get("monteverde-belmar-birds"));
    await checkWidth();
    await open("catalog?campSleep=roof&campFire=allowed&q=Don+Rafa");
    const campTripFilter = page.getByRole("combobox", { name: "Поездки через кемпинг" });
    await campTripFilter.selectOption("three");
    const campTripPreview = page.locator(".camp-trip-preview").first();
    await campTripPreview.waitFor();
    await page.locator('.card-heading a[href*="curubande-don-rafa-rooftent"], .route-card h3 a[href*="curubande-don-rafa-rooftent"]').first().click();
    const readyTrips = page.locator(".camp-trips:not(.lodging-options)");
    await readyTrips.waitFor();
    await checkWidth();
    await capture("camp-trips", readyTrips);
    await readyTrips.locator('a[href*="lindora-don-rafa-thermals-4x4-3"]').click();
    await heading(records.get("lindora-don-rafa-thermals-4x4-3"));
    assert.match(page.url(), /campTrip=three/);
    await checkWidth();
    await open("catalog?campSleep=roof&campFire=allowed&driveMax=120&sort=drive");
    await page.locator(".view-toggle").getByRole("button", { name: "Таблица" }).click();
    const comparison = page.locator(".camp-compare");
    await comparison.waitFor();
    const caprina = comparison.locator("tbody tr").filter({ hasText: "Caprina Land" });
    await caprina.waitFor();
    assert.match(await caprina.innerText(), /Calle El Tigre/);
    assert.match(await caprina.innerText(), /Разрешённое кострище/);
    assert.match(await caprina.innerText(), /в путеводителе/);
    const entries = await comparison.locator("tbody tr").count();
    assert(entries >= 4);
    await checkWidth();
    await capture("camp-table", comparison);
    await caprina.getByText("Условия", { exact: true }).click();
    await caprina.getByText("Контакты", { exact: true }).click();
    assert.match(await caprina.innerText(), /7114 0678/);
    await checkWidth();
    const campDownload = page.waitForEvent("download");
    await comparison.getByRole("button", { name: "Скачать CSV" }).click();
    const csvFile = await campDownload;
    assert.equal(csvFile.suggestedFilename(), "costa-rica-camping.csv");
    const rowsText = await readFile(await csvFile.path(), "utf8");
    assert.equal(rowsText.trim().split("\r\n").length, entries + 1);
    assert(rowsText.includes("poas-caprina-roof-camp") && !rowsText.includes("junquillal-cuajiniquil"));
    assert.match(await caprina.getByRole("link", { name: /Источник по автопалатке/ }).getAttribute("href"), /costaricacampsites/);
    await caprina.locator("th a[href*='place/poas-caprina-roof-camp']").click();
    await heading(records.get("poas-caprina-roof-camp"));
    assert.match(page.url(), /view=table/);

    await open("catalog?campSleep=roof");
    const proof = page.getByLabel("Крыша указана в источнике", { exact: true });
    await proof.selectOption("host");
    await page.locator('.route-card h3 a[href*="place/monteverde-aquarius-rooftent"]').waitFor();
    await proof.selectOption("vehicle");
    await page.locator('.route-card h3 a[href*="place/barva-adventure-4x4-camp"]').waitFor();
    await page.getByLabel("Вид палатки", { exact: true }).selectOption("tent");
    assert(!page.url().includes("roofProof="));
    await open("catalog?campSleep=tent&campPrivacy=private&campGuests=9");
    const guests = page.getByLabel("Сколько вас", { exact: true });
    const chachagua = page.locator('.route-card h3 a[href*="place/camp-finca-rio-chachaguita"]');
    await page.locator('.route-card h3 a[href*="place/camp-rancho-la-familia"]').waitFor();
    assert.equal(await chachagua.count(), 0);
    await guests.fill("10");
    await chachagua.waitFor();
    await page.getByLabel("Кострище", { exact: true }).selectOption("group");
    await page.locator(".view-toggle").getByRole("button", { name: "Таблица" }).click();
    await page.getByText("Бронь от 10 чел.", { exact: true }).waitFor();
    await capture("camp-group", page.locator(".camp-compare"));
    await page.locator(".view-toggle").getByRole("button", { name: "Список", exact: true }).click();
    await chachagua.click();
    await page.getByText("Минимум для брони", { exact: true }).waitFor();
    await checkWidth();
    const familySearch = "campSleep=roof&campFamily=1&campGuests=4&campNights=2&campAges=5%2C11";
    await open("catalog?" + familySearch + "&view=table");
    const familyRow = page.locator(".camp-compare tbody tr").filter({ has: page.locator('a[href*="place/arenal-azucar-view-fire"]') });
    await familyRow.locator(".stay-estimate").filter({ hasText: /44\s*000 ₡/ }).waitFor();
    const familyAges = page.getByLabel("Возраст детей, лет", { exact: true });
    await familyAges.fill("4,11");
    await familyRow.waitFor({state: "detached"});
    await familyAges.fill("5,11");
    await familyRow.waitFor();
    await checkWidth();
    await open("place/lindora-samy-family-coasts-14?" + familySearch + "&campMinutes=30&campDay=2");
    const variants = page.locator(".trip-variants");
    await variants.getByText("С семьёй в отелях", { exact: true }).waitFor();
    await variants.getByRole("link", { name: /С палаткой на крыше/ }).click();
    await heading(records.get("lindora-samy-roof-coasts-14").title);
    await variants.locator('[aria-current="page"]').getByText("С палаткой на крыше", { exact: true }).waitFor();
    assert(page.url().includes("campGuests=4") && !page.url().includes("campDay="));
    await capture("samy-variants", variants);
    await checkWidth();
    await open("place/lindora-samy-family-coasts-14?" + familySearch + "&campMinutes=30&campDay=2");
    const familyTripRow = page.locator(".trip-camping li").filter({ has: page.locator('a[href*="place/arenal-azucar-view-fire"]') });
    await familyTripRow.locator(".stay-estimate").filter({ hasText: /44\s*000 ₡/ }).waitFor();
    await checkWidth();
    await familyTripRow.locator('a[href*="place/arenal-azucar-view-fire"]').click();
    const familyPitch = page.locator(".pitch-list li").filter({ hasText: "Открытый участок для автомобиля" });
    await familyPitch.locator(".stay-estimate").filter({ hasText: /44\s*000 ₡/ }).waitFor();
    await familyPitch.locator(".host-questions summary").click();
    assert.match(await familyPitch.locator("p[lang=es]").innerText(), /5, 11.*tarifa nacional/s);
    await familyPitch.locator(".host-questions select").selectOption("tent");
    await familyPitch.getByText(/Для этого типа палатки/).waitFor();
    await checkWidth();
    await open("catalog?campSleep=tent&campFire=private&driveMax=120&campGuests=4&campNights=1&sort=drive&view=table");
    const vipRow = page.locator(".camp-compare tbody tr").filter({ hasText: "крытая зона с личным очагом" });
    await vipRow.waitFor();
    assert.match(await vipRow.innerText(), /24\s*000 ₡/);
    const nightsFilter = page.getByLabel("Сколько ночей", { exact: true });
    await nightsFilter.fill("2");
    await vipRow.getByText(/40\s*000 ₡.*без доплат/).waitFor();
    await checkWidth();
    await open("place/escapadita?campGuests=4&campNights=1");
    await page.locator(".pitch-list .stay-estimate").filter({ hasText: /21\s*000 ₡/ }).waitFor();
    await page.locator(".pitch-list .stay-estimate").filter({ hasText: /24\s*000 ₡/ }).waitFor();
    await checkWidth();
    await open("catalog?campSleep=tent&driveMax=30&sort=drive&view=table&campGuests=4&campNights=1&campFamily=1&campAges=5%2C11");
    const driveChoice = page.getByRole("combobox", { name: /^Время в дороге/ });
    const almaOffer = page.locator(".camp-compare tbody tr").filter({ hasText: "Alma con Calma" });
    await almaOffer.getByText(/17\s*000 ₡/).first().waitFor();
    assert.equal(await driveChoice.inputValue(), "30");
    await checkWidth();
    await open("catalog?campSleep=roof&campFire=allowed&driveMax=30&sort=drive");
    await page.getByRole("button", { name: "Поискать в пределах часа", exact: true }).click();
    await page.locator('.route-card h3 a[href*="place/poas-caprina-roof-camp"]').first().waitFor();
    assert.equal(await driveChoice.inputValue(), "60");
    assert.match(page.url(), /campFire=allowed/);
    await checkWidth();
    await open("catalog?campSleep=tent&campFire=private&driveMax=60");
    const prados = page.locator('.route-card h3 a[href*="place/atenas-prados-private-fire"]');
    await prados.waitFor();
    await prados.click();
    await page.getByRole("heading", { name: "Площадки и правила кемпинга" }).waitFor();
    await page.getByText("Личное кострище", { exact: true }).waitFor();
    await page.locator(".dossier-links").getByRole("link", { name: "Исправить карту", exact: true }).waitFor();
    await page.getByRole("region", { name: "Карта маршрута" }).getByRole("link", { name: "Исправить карту", exact: true }).waitFor();
    await checkWidth();

    await open("catalog?q=Babsita&campSleep=roof&campFire=private&date=2026-12-19");
    const fallback = page.getByRole("button", { name: "Палатка на крыше · кострище может быть общим (1)" });
    await fallback.waitFor();
    await checkWidth();
    await capture("campsites", page.locator(".empty"));
    await fallback.click();
    const camp = page.locator('.route-card h3 a[href*="place/babsita-roof-estrella"]');
    await camp.waitFor();
    assert.match(page.url(), /q=Babsita/);
    assert.match(page.url(), /campFire=designated/);
    await camp.click();
    await page.getByText("Вопросы хозяину на испанском", { exact: true }).click();
    const question = page.locator(".host-questions p");
    assert.match(await question.innerText(), /19\/12\/2026/);
    assert.match(await question.innerText(), /tienda de techo/);
    assert.match(await question.innerText(), /uso exclusivo/);
    await checkWidth();
    await capture("questions", page.locator(".pitch-list"));
    await open("place/junquillal?campSleep=roof");
    await heading(records.get("junquillal"));
    await page.getByText("Вопросы хозяину на испанском", { exact: true }).click();
    assert.match(await question.innerText(), /no se permiten fogatas/);
    assert.doesNotMatch(await question.innerText(), /uso exclusivo/);
    await open("place/camp-camping-la-potrilla?campGuests=4");
    await heading(records.get("camp-camping-la-potrilla"));
    const hostDraft = page.locator(".host-questions");
    await hostDraft.locator("summary").click();
    await hostDraft.getByLabel("Дата заезда").fill("2026-12-20");
    await hostDraft.getByLabel("Ночей").fill("2");
    await hostDraft.getByLabel("Спросить про палатку").selectOption("roof");
    await hostDraft.getByLabel("Едем с детьми").check();
    const draftText = await question.innerText();
    assert.match(draftText, /20\/12\/2026 por 2 noches para 4 personas/);
    assert.match(draftText, /tienda de techo/);
    assert.match(draftText, /niños/);
    const draftUrl = new URL(await hostDraft.locator("a").getAttribute("href"));
    assert.equal(draftUrl.origin + draftUrl.pathname, "https://wa.me/50660314465");
    assert.equal(draftUrl.searchParams.get("text"), draftText);
    await checkWidth();
    await capture("draft", hostDraft);
    await open("place/camp-camping-herradura-sol-y-luna");
    await heading(records.get("camp-camping-herradura-sol-y-luna"));
    assert.equal(await hostDraft.locator("a").count(), 0);
    await open("place/poas-caprina-roof-camp?campSleep=roof");
    await heading(records.get("poas-caprina-roof-camp"));
    await hostDraft.locator("summary").click();
    const roofUrl = new URL(await hostDraft.locator("a").getAttribute("href"));
    assert.equal(roofUrl.pathname, "/50671140678");
    assert.match(roofUrl.searchParams.get("text"), /tienda de techo/);
    await open("place/finca-koki");
    await heading(records.get("finca-koki"));
    await hostDraft.last().locator("summary").click();
    assert.match(await question.last().innerText(), /a la orilla del río Poás/);

    for (const origin of ["lindora", "sanJose"]) {
      await open(`catalog?campSleep=roof&sort=drive&origin=${origin}`);
      const routes = page.locator(".route-card h3 a");
      await routes.first().waitFor();
      const times = (await routes.evaluateAll(nodes => nodes.map(a => a.hash.split("?")[0].split("/")[1])))
        .map(id => records.get(id).drive?.[origin]?.minutes ?? Infinity);
      assert(times.length >= 3 && Number.isFinite(times[2]));
      assert.deepEqual(times, [...times].sort((a, b) => a - b));
      await checkWidth();
    }
    await open("catalog?kind=event&region=central&date=2026-12-13");
    const bySchedule = page.getByRole("checkbox", { name: /Только по опубликованному графику/ });
    await bySchedule.check();
    const artFair = page.locator('.route-card h3 a[href*="place/sj-fiesta-del-rayon-dec-2026"]');
    await artFair.waitFor();
    assert.match(page.url(), /scheduled=1/);
    await checkWidth();
    await capture("schedule-filter", page.locator(".drive-filters"));
    const dateField = page.getByLabel("Дата поездки", { exact: true });
    await dateField.fill("2026-12-15");
    await page.locator('.route-card h3 a[href*="place/sj-safari-navideno-15-dec-2026"]').waitFor();
    assert.equal(await artFair.count(), 0);
    await dateField.fill("");
    await bySchedule.waitFor({ state: "hidden" });
    assert.doesNotMatch(page.url(), /scheduled=1/);
    await page.getByRole("button", { name: "Поездки по дням с палаткой на крыше", exact: true }).click();
    await page.locator('.route-card h3 a[href*="sleep=roof"]').first().waitFor();
    assert.match(page.url(), /kind=trip/);
    await checkWidth();
    const newDrive = records.get("lindora-garza-roof-guiones-3");
    await open("place/" + newDrive.id);
    await heading(newDrive);
    await checkWidth();

    await open("catalog?activity=hiking&kmMin=15&kmMax=20&driveMax=60&date=2026-12-11");
    await page.locator('.route-card h3 a[href*="place/coronado-el-iral-cajon-15"]').waitFor();
    await page.getByText(/Пятница.*по опубликованному графику/).first().waitFor();

    const picoRoute = records.get("bebedero-ventolera-pico-blanco-16");
    await page.getByLabel("Набор до, м").fill("800");
    await page.getByRole("combobox", { name: "Форма маршрута" }).selectOption("loop");
    const picoResult = page.locator('.route-card h3 a[href*="place/bebedero-ventolera-pico-blanco-16"]');
    await picoResult.waitFor();
    assert.equal(await page.locator('.route-card h3 a[href*="place/bebedero-bandera-san-antonio-16"]').count(), 0);
    assert.match(await picoResult.getAttribute("href"), /gainMax=800/);
    await checkWidth();
    await capture("gain-filter", page.locator(".filter-subrow"));
    await picoResult.click();
    await heading(picoRoute);
    const metrics = page.locator(".trail-profile");
    assert.match(await metrics.innerText(), /782 м/);
    assert.match(await metrics.innerText(), /6 ч 34 мин/);
    assert.equal(await metrics.locator("a").getAttribute("href"), atlas.sources[picoRoute.dossier.profile.source].url);
    await capture("pico", metrics);
    await checkWidth();
    const escazuRecord = records.get("escazu-network-municipal");
    await open("place/" + escazuRecord.id);
    await heading(escazuRecord);
    const paths = page.locator(".route-map");
    const pathSelect = paths.getByLabel("Участок на карте");
    await pathSelect.waitFor();
    assert.equal(await pathSelect.locator("option").count(), 19);
    await pathSelect.selectOption("zpce-fragment-2");
    await paths.getByText("О тропах", { exact: false }).waitFor();
    assert.equal(await paths.locator(".route-map-stops li").count(), 2);
    await paths.getByRole("button", { name: "Скачать точки GPX" }).waitFor();
    await checkWidth();
    await open("place/arenal-monteverde-road-options");
    await paths.getByLabel("Вариант на карте").selectOption("arenal-monteverde-road-options-north");
    await paths.getByText(/112,1 км.*Нуэво|Через Нуэво-Ареналь/).last().waitFor();
    assert.equal(await paths.locator(".route-map-stops li").count(), 4);
    await checkWidth();

    const place = records.get("cloudbridge");
    await open("place/cloudbridge");
    await heading(place);
    const photo = place.dossier.photos[0];
    await page.waitForFunction(alt => Array.from(document.images).some(img => img.alt === alt && img.naturalWidth > 0), photo.alt);
    await page.locator('a[href="' + photo.licenseUrl + '"]').first().waitFor({ state: "attached" });
    const map = page.locator(".route-map");
    await map.locator(".leaflet-marker-icon").first().waitFor({ state: "attached" });
    const stop = map.locator(".route-map-stops li").first();
    await stop.locator("button").click();
    assert.equal(await stop.locator("button").getAttribute("aria-pressed"), "true");
    const pin = place.dossier.stops[0];
    const [lat, lng] = pin.coords;
    const expected = pin.source === "osm-cr-points"
      ? "https://www.openstreetmap.org/?mlat=" + lat + "&mlon=" + lng + "#map=16/" + lat + "/" + lng
      : atlas.sources[pin.source].url;
    assert.equal(await stop.getByRole("link", { name: "Источник координат" }).getAttribute("href"), expected);
    const download = page.waitForEvent("download");
    await map.getByRole("button", { name: /Скачать.*GPX/ }).click();
    const gpx = await readFile(await (await download).path(), "utf8");
    assert.equal((gpx.match(/<wpt /g) || []).length, place.dossier.stops.length);

    const clip = page.locator(".media-section li").filter({
      has: page.locator('a[href="https://www.youtube.com/watch?v=Q93OSbfF8BI"]'),
    });
    await clip.getByRole("button", { name: "Смотреть в карточке" }).click();
    await clip.locator('iframe[src="https://www.youtube-nocookie.com/embed/Q93OSbfF8BI"]').waitFor({ state: "attached" });
    await clip.getByRole("button", { name: "Свернуть плеер" }).click();
    assert.equal(await clip.locator("iframe").count(), 0);
    await checkWidth();

    const beach = records.get("playa-organos-paquera");
    const beachPhoto = beach.dossier.photos.find(item => item.file === "organos-paquera-atlas.jpg");
    assert(beachPhoto, "Playa Órganos is missing its credited photo");
    await open("place/" + beach.id);
    await heading(beach);
    await page.waitForFunction(alt => Array.from(document.images).some(img => img.alt === alt && img.naturalWidth > 0), beachPhoto.alt);
    await checkWidth();

    const fieldTrip = records.get("nicoya-bikepack-6");
    await open("expeditions?q=Nicoya&detail=track&material=video");
    const tripCard = page.locator(".route-card").filter({
      has: page.locator('h3 a[href*="place/nicoya-bikepack-6"]'),
    });
    await tripCard.getByRole("link", { name: fieldTrip.title }).click();
    await heading(fieldTrip);
    await page.waitForFunction(src => Array.from(document.images).some(img =>
      img.src.endsWith("/" + src) && img.naturalWidth > 0), fieldTrip.dossier.photos[0].file);
    await page.getByRole("list", { name: "Галереи и фотоотчёты" })
      .getByRole("link", { name: /BIKEPACKING.com · Nicoya Peninsula Traverse/ }).waitFor();
    const firstTripVideo = page.getByRole("list", { name: "Видео", exact: true }).locator("li").first();
    await firstTripVideo.getByRole("button", { name: "Смотреть в карточке" }).click();
    await firstTripVideo.locator('iframe[src="https://www.youtube-nocookie.com/embed/4JXi8OMG6Gc"]').waitFor();
    const fieldMap = page.getByRole("region", { name: "Карта маршрута" });
    const itineraryTrack = fieldMap.getByRole("link", { name: /карта перехода по Никое/ });
    await itineraryTrack.waitFor();
    assert.equal(await itineraryTrack.getAttribute("href"), "https://ridewithgps.com/routes/5717460");
    assert.equal(await fieldMap.locator(".route-map-stops li").count(), fieldTrip.dossier.stops.length);
    await checkWidth();

    const waterfall = records.get("oropendola-guachipelin-walk");
    await open("place/" + waterfall.id);
    await heading(waterfall);
    await page.waitForFunction(() => Array.from(document.images).some(img =>
      img.src.endsWith("/oropendola-guachipelin-commons.jpg") && img.naturalWidth > 0));
    const waterfallMap = page.getByRole("region", { name: "Карта маршрута" });
    const waterfallTrack = waterfallMap.getByRole("link", { name: /авторский трек к Оропендоле/ });
    await waterfallTrack.waitFor();
    assert.equal(await waterfallTrack.getAttribute("href"), atlas.sources[waterfall.dossier.track].url);
    assert.equal(await waterfallMap.locator(".route-map-stops li").count(), 3);
    await checkWidth();

    const trip = atlas.records.find(record => record.dossier.stageCover);
    await open("place/" + trip.id);
    await heading(trip);
    await page.locator(".detail-photo").getByText(/Остановка ·/).waitFor();
    const stage = page.locator(".stage-media");
    await stage.locator("summary").click();
    await stage.locator('a[href*="place/' + trip.dossier.stageCover.record + '"]').first().waitFor();
    await checkWidth();
    await open("sources?posts=1");
    const library = page.locator(".post-library");
    const extraPosts = atlas.social.additionalPosts;
    const allPostsCount = atlas.social.postIndex.length + extraPosts.length;
    const countPosts = count => library.getByText(`Найдено ${count} из ${allPostsCount}`, { exact: true }).waitFor();
    await countPosts(allPostsCount);
    const sourcePicker = library.getByRole("combobox", { name: "Источник публикации" });
    const mentions = [...atlas.social.postIndex, ...extraPosts].filter(post => post.embedded);
    await sourcePicker.selectOption("embedded");
    await countPosts(mentions.length);
    const mentionLink = library.getByRole("link", { name: /^Где упомянуто/ }).first();
    await mentionLink.waitFor();
    const publisherUrls = new Set(mentions.map(post => atlas.sources[post.embedded.publisher].url));
    assert(publisherUrls.has(await mentionLink.getAttribute("href")));
    await sourcePicker.selectOption("extra");
    await countPosts(extraPosts.length);
    const extraPost = extraPosts.find(post => post.profiles.length && post.places.length && !post.published);
    const placeBox = library.getByRole("searchbox", { name: "Место или маршрут в публикации" });
    await placeBox.fill(extraPost.url);
    await countPosts(1);
    const resultList = library.locator(".post-results");
    await resultList.getByText(/Дата не указана/).first().waitFor();
    await resultList.locator('a[href*="place/"]').first().click();
    await heading(records.get(extraPost.places[0]));
    await page.getByRole("link", { name: "К публикациям" }).click();
    await countPosts(1);
    assert.equal(await sourcePicker.inputValue(), "extra");
    await placeBox.fill("");
    await sourcePicker.selectOption("external");
    const externalPosts = extraPosts.filter(post => !post.profiles.length);
    await countPosts(externalPosts.length);
    await placeBox.fill("https://www.instagram.com/reel/Dg2FkCoMGdm/?utm_source=test");
    await countPosts(1);
    assert.equal(await placeBox.inputValue(), "Dg2FkCoMGdm");
    assert.equal(await resultList.locator('a[href*="place/"]').count(), 3);
    assert.equal(await resultList.locator('a[href*="place/lindora-samy-roof-coasts-14"]').count(), 1);
    await placeBox.fill("");
    const externalAuthor = library.getByRole("searchbox", { name: "Автор публикации" });
    await externalAuthor.fill("@samyleaves");
    await countPosts(1);
    await resultList.locator('a[href="https://www.instagram.com/samyleaves/"]').waitFor();
    await externalAuthor.fill("");
    await countPosts(externalPosts.length);
    await checkWidth();
    const downloading = page.waitForEvent("download");
    await library.getByRole("button", { name: "Скачать выборку CSV" }).click();
    const postFile = await downloading;
    assert.equal(postFile.suggestedFilename(), "costa-rica-posts.csv");
    const postData = await readFile(await postFile.path(), "utf8");
    assert.equal(postData.trim().split("\r\n").length, externalPosts.length + 1);
    assert(externalPosts.every(item => postData.includes(item.url)));
    await library.getByRole("combobox", { name: "Подпись к публикации" }).selectOption("available");
    await countPosts(0);
    assert.equal(await library.getByRole("button", { name: "Скачать выборку CSV" }).count(), 0);
    await open("sources?posts=1&collection=apify&topic=camping");
    const matches = atlas.social.postIndex.filter(item => item.topics.includes("camping"));
    await countPosts(matches.length);
    const binding = library.getByRole("combobox", { name: "Привязка к атласу" });
    await binding.selectOption("1");
    await library.getByRole("combobox", { name: "Тема публикации" }).selectOption("trailrun");
    const race = library.locator('a[href*="place/monteverde-moon-expedition-99"]');
    await race.first().waitFor();
    await checkWidth();
    await capture("post-index", library);
    await race.first().click();
    await heading(records.get("monteverde-moon-expedition-99"));
    await page.getByRole("link", { name: "К публикациям" }).click();
    await race.first().waitFor();
    assert.equal(await library.getByRole("combobox", { name: "Тема публикации" }).inputValue(), "trailrun");
    assert.equal(await binding.inputValue(), "1");
    await open("sources?posts=1&linked=0&text=available");
    assert.equal(await binding.inputValue(), "0");
    const unmatched = atlas.social.postIndex.filter(item => item.hasText && item.places.length === 0);
    await countPosts(unmatched.length);
    const suggested = unmatched.find(item => item.inspiration);
    await placeBox.fill(suggested.url);
    await countPosts(1);
    await resultList.getByText("Идея по теме", { exact: true }).waitFor();
    assert.equal(await resultList.locator('a[href*="place/"]').count(), 1);
    await resultList.locator(`a[href*="place/${suggested.inspiration.id}"]`).click();
    await heading(records.get(suggested.inspiration.id));
    await page.getByRole("link", { name: "К публикациям" }).click();
    await countPosts(1);
    assert.equal(await binding.inputValue(), "0");
    await binding.selectOption("1");
    await countPosts(0);
    await checkWidth();
    await open("sources?posts=1&text=missing");
    const countMissing = atlas.social.postIndex.filter(item => !item.hasText).length;
    await countPosts(countMissing);
    await library.getByRole("link", { name: /Сайт автора/ }).first().waitFor();
    await library.getByRole("button", { name: "Сбросить" }).click();
    const placeInput = library.getByRole("searchbox", { name: "Место или маршрут в публикации" });
    await placeInput.fill("Pandora");
    await library.getByRole("combobox", { name: "Подпись к публикации" }).selectOption("available");
    const pandora = library.locator('a[href*="place/turrialba-pandora-virtudes-21"]');
    await pandora.first().click();
    await heading(records.get("turrialba-pandora-virtudes-21"));
    await page.getByRole("link", { name: "К публикациям" }).click();
    await pandora.first().waitFor();
    assert.equal(await placeInput.inputValue(), "Pandora");
    await placeInput.fill("Пандора");
    await pandora.first().waitFor();
    await checkWidth();
    await open("sources?coverage=apify");
    await page.locator(".apify-sample").first().waitFor();
    assert.equal(await page.locator(".apify-sample").count(), atlas.social.overview.apifySamples);
    const exportText = async button => {
      const saving = page.waitForEvent("download");
      await button.click();
      return readFile(await (await saving).path(), "utf8");
    };
    const receipts = atlas.social.overview.publicAccess;
    const covered = atlas.social.profiles.filter(p => p.access.credited > 0);
    for (const flag of ["credited", "unconfirmed"]) {
      await open("sources?coverage=" + flag);
      const rows = atlas.social.profiles.filter(p => !!p.access.credited === (flag === "credited"));
      const csv = await exportText(page.getByRole("button", { name: "Скачать профили · CSV (" + rows.length + ")" }));
      assert(rows.every(p => csv.includes(p.url)));
      assert.equal(csv.trim().split(/\r?\n/).length, rows.length + 1);
      if (flag === "credited") {
        await page.locator(".profile-proof a").first().click();
        await countPosts(covered[0].access.credited);
        await library.locator(".post-read").first().waitFor();
      }
      await checkWidth();
    }
    await open("sources?posts=1&collection=readable");
    await countPosts(receipts.texts);
    await open("sources?posts=1&collection=credited");
    await countPosts(receipts.creditedPosts);
    await open("sources?posts=1&collection=noCaption");
    await countPosts(receipts.posts - receipts.texts);
    await checkWidth();
    const travelerUrl = "https://www.instagram.com/guanacaste_traveler/";
    await open("sources?posts=1&linked=0&author=" + encodeURIComponent(travelerUrl));
    const authorTours = library.locator(".author-tours");
    await authorTours.locator("summary").click();
    await authorTours.locator('a[href*="coco-kuna-vela-sunset"]').click();
    await heading(records.get("coco-kuna-vela-sunset"));
    await page.getByRole("link", { name: "К публикациям" }).click();
    await authorTours.waitFor();
    assert.equal(await library.getByRole("searchbox", { name: "Автор публикации" }).inputValue(), travelerUrl);
    assert.equal(await library.getByRole("combobox", { name: "Привязка к атласу" }).inputValue(), "0");
    await checkWidth();
    await open("sources?coverage=apify");
    const sampled = atlas.social.profiles.find(profile => profile.apify.count > 0);
    await page.locator(".profile-identity").getByText("Посты из выборки →", { exact: true }).first().click();
    await countPosts(sampled.apify.count);
    assert.equal(await library.getByRole("searchbox", { name: "Автор публикации" }).inputValue(), sampled.url);
    await open("sources?coverage=apify");
    const profileFilter = page.getByRole("combobox", { name: "Материалы профиля" });
    await profileFilter.selectOption("apify-blocked");
    assert.equal(await page.locator(".apify-sample").count(), atlas.social.overview.apifyChecked - atlas.social.overview.apifySamples);
    const alternatives = page.locator(".profiles-list .publisher-cards");
    assert.equal(await alternatives.count(), atlas.social.overview.apifyChecked - atlas.social.overview.apifySamples);
    await alternatives.first().locator("summary").click();
    await alternatives.first().locator('a[href*="place/"]').first().waitFor();
    await checkWidth();
    await profileFilter.selectOption("apify-pending");
    assert.equal(await page.locator(".profiles-list > div").count(), atlas.social.overview.profiles - atlas.social.overview.apifyChecked);
    await checkWidth();
    await open("sources");
    await page.getByText("Рейтинг Instagram и Facebook", { exact: true }).click();
    await page.getByRole("combobox", { name: "Материалы профиля" }).selectOption("publisher-pages");
    const readPages = page.locator(".profiles-list .publisher-read-pages").first();
    await readPages.locator("summary").click();
    const articleLink = readPages.getByRole("link").first();
    await articleLink.waitFor();
    assert.match(await articleLink.getAttribute("href"), /^https:\/\//);
    const pendingPosts = atlas.social.publisherReview.nativeCandidates;
    if (pendingPosts.length) {
      const queue = page.locator("details.evidence-list").filter({ hasText: /^Публикации к сверке/ });
      await queue.locator("summary").click();
      const first = pendingPosts[0];
      await queue.locator(`a[href="${first.url}"]`).first().waitFor();
      assert(await queue.locator(`a[href="${first.article}"]`).count() > 0);
      assert.equal(await queue.locator(".source-directory > div").count(), pendingPosts.length);
    }
    await checkWidth();

    await open("catalog?q=School+Put-In&detail=route-map");
    const paddlingCard = page.locator(".route-card").filter({
      has: page.locator('h3 a[href*="place/pejibaye-school-own-packraft"]'),
    });
    const paddling = records.get("pejibaye-school-own-packraft");
    await paddlingCard.getByRole("link", { name: paddling.title }).click();
    await heading(paddling);
    await page.waitForFunction(() => Array.from(document.images).some(img =>
      img.src.endsWith("/pejivalle-landscape-commons.jpg") && img.naturalWidth > 0));
    await page.getByRole("region", { name: "Карта маршрута" })
      .getByRole("link", { name: /спуски, выходы и ориентиры Río Pejibaye/ }).waitFor();
    await checkWidth();

    const boca = records.get("boca-tapada-lodge-river-weekend-2");
    await open("place/" + boca.id);
    await heading(boca);
    const bocaMap = page.getByRole("region", { name: "Карта маршрута" });
    const roadDownload = page.waitForEvent("download");
    await bocaMap.getByRole("button", { name: "Скачать GPX", exact: true }).click();
    const roadGpx = await readFile(await (await roadDownload).path(), "utf8");
    assert.equal((roadGpx.match(/<trkpt /g) || []).length, atlas.lines[boca.dossier.line].coords.length);
    assert.equal((roadGpx.match(/<wpt /g) || []).length, boca.dossier.stops.length);
    await checkWidth();

    const rioVista = records.get("pacuare-rio-vista-raft-zip-3");
    await open("place/" + rioVista.id);
    await heading(rioVista);
    await page.waitForFunction(() => Array.from(document.images).some(img =>
      img.src.endsWith("/pacuare-rafting-river-commons.jpg") && img.naturalWidth > 0));
    const lodgeVideo = page.getByRole("list", { name: "Видео", exact: true })
      .getByRole("link", { name: /видео о комнатах Rio Vista Lodge/ });
    await lodgeVideo.waitFor();
    assert.equal(await lodgeVideo.getAttribute("href"), "https://www.youtube.com/watch?v=_EQG_vyFaB0");
    await checkWidth();

    const parkRoute = records.get("san-lorenzo-wildcamp-roof");
    const parkPoint = parkRoute.dossier.stops.find(stop => stop.point === "san-ramon-central-area");
    await open("place/" + parkRoute.id);
    await heading(parkRoute);
    await page.locator(".detail-photo figcaption").getByText(/Остановка · Центральный парк Сан-Рамона/).waitFor();
    const parkStop = page.locator(".route-map-stops li").filter({ hasText: parkPoint.name });
    await parkStop.locator(".point-photo-icon").waitFor();
    assert.equal(await parkStop.locator(".stop-photo").count(), 0);
    await parkStop.getByRole("button").click();
    const parkPhoto = parkStop.locator(".stop-photo");
    await parkPhoto.locator("img").scrollIntoViewIfNeeded();
    await page.waitForFunction(file => [...document.querySelectorAll(".stop-photo img")].some(
      photo => photo.src.endsWith("/" + file) && photo.naturalWidth > 0
    ), parkPoint.photo.file);
    assert.equal(await parkPhoto.getByRole("link", { name: parkPoint.photo.author }).getAttribute("href"), parkPoint.photo.original);
    assert.equal(await parkPhoto.getByRole("link", { name: parkPoint.photo.license }).getAttribute("href"), parkPoint.photo.licenseUrl);
    await checkWidth();

    const localRide = records.get("senderos-rodeo-picagres-mtb-37");
    await open("catalog?q=Picagres");
    const localCard = page.locator(".route-card").filter({
      has: page.locator('h3 a[href*="senderos-rodeo-picagres-mtb-37"]'),
    });
    await localCard.locator(".route-preview").getByText("Схема точек").waitFor();
    assert.equal(await localCard.locator(".preview-plot polyline").count(), 0);
    assert.equal(await localCard.locator(".preview-plot circle").count(), localRide.dossier.stops.length);
    await localCard.getByRole("link", { name: localRide.title }).click();
    await heading(localRide);
    await page.getByRole("heading", { name: "Ориентиры на карте", exact: true }).waitFor();
    const localMap = page.getByRole("region", { name: "Карта маршрута" });
    const localTrack = atlas.sources[localRide.dossier.track].url;
    await localMap.locator('a[href="' + localTrack + '"]').waitFor();
    await page.getByRole("list", { name: "Галереи и фотоотчёты" }).getByRole("link", { name: /Senderos de Colón/ }).waitFor();
    await checkWidth();
    const uvita = records.get("lindora-uvita-colonia-3");
    await open("place/" + uvita.id);
    await heading(uvita);
    const coastMap = page.getByRole("region", { name: "Карта маршрута" });
    const coastSelector = coastMap.getByLabel("Участок на карте");
    const coastExport = coastMap.getByRole("button", { name: "Скачать GPX", exact: true });
    await coastSelector.selectOption("day-2");
    const withGate = await exportText(coastExport);
    const gate = uvita.dossier.stops.find(stop => stop.point === "marino-uvita-gate");
    const gateCoords = `lat="${gate.coords[0]}" lon="${gate.coords[1]}"`;
    assert(withGate.includes("<wpt " + gateCoords));
    await coastSelector.selectOption(uvita.stages[1].segments[0]);
    const officeOnly = await exportText(coastExport);
    assert(!officeOnly.includes("<wpt " + gateCoords));
    assert.deepEqual(withGate.match(/<trkpt [^>]+>/g), officeOnly.match(/<trkpt [^>]+>/g));
    await checkWidth();
    const coasts = records.get("lindora-samy-family-coasts-14");
    await open("place/" + coasts.id);
    await heading(coasts);
    const nearbyTents = page.locator(".trip-camping");
    await nearbyTents.locator("summary").click();
    await nearbyTents.getByLabel("День поездки", { exact: true }).selectOption("2");
    await nearbyTents.getByLabel("От лагеря до остановки").selectOption("30");
    await nearbyTents.getByLabel("Гостей в лагере").fill("4");
    await nearbyTents.locator('a[href*="place/arenal-azucar-view-fire"]').waitFor({ timeout: 8000 });
    const tripCsv = await exportText(nearbyTents.getByRole("button", { name: /Скачать кемпинги/ }));
    assert.match(tripCsv, /arenal-azucar-view-fire/);
    assert.match(tripCsv, /mistico/);
    assert(!tripCsv.includes("malpais-mar-azul"));
    await nearbyTents.getByLabel("Огонь на стоянке").selectOption("private");
    await nearbyTents.getByText(/Такого сочетания/).waitFor();
    await checkWidth();
    await nearbyTents.locator("summary").click();
    const itineraryMap = page.getByRole("region", { name: "Карта маршрута" });
    const selector = itineraryMap.getByLabel("Участок на карте");
    await selector.selectOption("day-3");
    const carDay = await exportText(itineraryMap.getByRole("button", { name: "Скачать GPX", exact: true }));
    assert.equal((carDay.match(/<trk>/g) || []).length, 2);
    assert.equal((carDay.match(/<wpt /g) || []).length, 4);
    await selector.selectOption("day-9");
    const landing = await exportText(itineraryMap.getByRole("button", { name: "Скачать точки GPX", exact: true }));
    assert(!landing.includes("<trk>"));
    assert.equal((landing.match(/<wpt /g) || []).length, 2);
    assert.equal(await itineraryMap.locator(".route-map-marker").count(), 2);
    await checkWidth();
    await selector.selectOption("");
    assert.equal(await itineraryMap.locator(".route-map-marker").count(), coasts.dossier.stops.length);
    const ira = records.get("lindora-irazu-turrialba-roof-3");
    await open("place/" + ira.id);
    await heading(ira);
    const fuelMap = page.getByRole("region", { name: "Карта маршрута" });
    const layer = fuelMap.getByRole("checkbox", { name: /На карте и в GPX/ });
    const exportRoad = fuelMap.getByRole("button", { name: "Скачать GPX", exact: true });
    await layer.waitFor();
    assert(!await layer.isChecked());
    assert(!(await exportText(exportRoad)).includes("<type>fuel</type>"));
    const segmentId = ira.stages[1].segments[0];
    await fuelMap.getByRole("combobox").selectOption(segmentId);
    await layer.check();
    await fuelMap.locator(".road-pin.fuel").waitFor();
    const pins = fuelMap.locator(".road-pin");
    assert.equal(await pins.count(), atlas.lines[segmentId].services.length);
    const withSupply = await exportText(exportRoad);
    assert(withSupply.includes("<type>fuel</type>") && withSupply.includes("<type>market</type>"));
    assert(withSupply.includes("Full Pacayas") && !withSupply.includes("Walmart Curridabat"));
    assert.equal((withSupply.match(/<trk>/g) || []).length, 1);
    await checkWidth();
    await capture("supplies", fuelMap);
    await fuelMap.getByRole("button", { name: /На карте · Full Pacayas/ }).click();
    await fuelMap.locator(".leaflet-popup-content").getByText(/Full Pacayas/).waitFor();
    await fuelMap.getByRole("combobox").selectOption(ira.stages[0].segments[0]);
    await fuelMap.getByText("Walmart Curridabat", { exact: true }).first().waitFor();
    assert.equal(await fuelMap.locator(".road-pin[title*='Pacayas']").count(), 0);
    await layer.uncheck();
    await pins.first().waitFor({ state: "detached" });
    const info = page.locator(".stage-supplies").nth(1);
    await info.locator("summary").click();
    await info.getByRole("link", { name: /ARESEP/ }).first().waitFor();
    await checkWidth();
    await page.getByRole("button", { name: "Взять за основу поездки" }).click();
    const planFile = page.getByRole("button", { name: "Скачать план" });
    const officeCopy = await exportText(planFile);
    assert(officeCopy.includes("Full Pacayas") && officeCopy.includes("Walmart Curridabat"));
    await page.locator(".trip-day").nth(1).getByRole("button", { name: /Убрать из поездки/ }).first().click();
    const adjustedCopy = await exportText(planFile);
    assert(!adjustedCopy.includes("Full Pacayas") && adjustedCopy.includes("Walmart Curridabat"));
    await open("place/lindora-grecia-miramar-monteverde-roof-5");
    await fuelMap.getByRole("combobox").selectOption("lindora-grecia-miramar-monteverde-roof-5-day-3");
    await fuelMap.getByText(/Заправьтесь и возьмите воду до выезда/).waitFor();
    assert.equal(await layer.count(), 0);
    await open("place/lindora-zarcero-ramon-1");
    await page.getByRole("button", { name: "Взять за основу поездки" }).click();
    const singleDay = page.locator(".trip-day");
    await singleDay.getByRole("button", { name: "Карта дня" }).click();
    assert.equal(await singleDay.count(), 1);
    await singleDay.getByRole("checkbox", { name: /На карте и в GPX/ }).waitFor();
    const dayFile = await exportText(planFile);
    assert(dayFile.includes("Mi Gas Coyol") && dayFile.includes("Maxi Palí San Ramon"));
    const dayGpx = await exportText(singleDay.getByRole("button", { name: "Скачать GPX", exact: true }));
    assert.equal((dayGpx.match(/<trk>/g) || []).length, 1);
    await checkWidth();
    const lake = records.get("laguna-rio-cuarto-paddle");
    const notice = lake.dossier.accessNotice;
    const noticeUrl = atlas.sources[notice.sources[0]].url;
    await open("catalog?q=Laguna+R%C3%ADo+Cuarto");
    const lakeCard = page.locator(".route-card").filter({ has: page.getByRole("link", { name: lake.title, exact: true }) });
    await lakeCard.locator(".access-notice").getByText(notice.title, { exact: true }).waitFor();
    await lakeCard.getByRole("link", { name: lake.title, exact: true }).click();
    await heading(lake);
    await page.locator(`.access-notice a[href="${noticeUrl}"]`).waitFor();
    await page.getByRole("button", { name: "Добавить в поездку" }).click();
    await page.getByRole("button", { name: "Открыть поездку" }).click();
    await page.locator(".trip-stop .access-notice").getByText(notice.title, { exact: true }).waitFor();
    const tripHtml = await exportText(page.getByRole("button", { name: "Скачать план" }));
    assert(tripHtml.includes(notice.text) && tripHtml.includes(noticeUrl));
    const tripGpx = await exportText(page.getByRole("button", { name: "Скачать GPX поездки" }));
    assert(tripGpx.includes(notice.title));
    await checkWidth();

    const huleWeekend = records.get("rio-cuarto-hule-2");
    await open("place/" + huleWeekend.id);
    await heading(huleWeekend);
    const huleMap = page.getByRole("region", { name: "Карта маршрута" });
    const stageSelect = huleMap.getByLabel("Участок на карте");
    const exportHule = huleMap.getByRole("button", { name: "Скачать GPX", exact: true });
    assert.equal((await exportText(exportHule)).match(/<trkseg>/g)?.length, 4);
    await stageSelect.selectOption("hule-public-downhill");
    const huleGpx = await exportText(exportHule);
    assert.equal(huleGpx.match(/<trkseg>/g)?.length, 1);
    assert.equal(huleGpx.match(/<trkpt /g)?.length, atlas.lines["hule-public-downhill"].coords.length);
    assert.equal(huleGpx.match(/<wpt /g)?.length, 2);
    await checkWidth();

    const canoe = records.get("penshurt-aviarios-buttercup-canoe");
    await open("catalog?activity=canoe&q=Aviarios");
    const canoeCard = page.locator(".route-card").filter({ has: page.getByRole("link", { name: canoe.title, exact: true }) });
    await canoeCard.getByText("Каноэ", { exact: true }).waitFor();
    await canoeCard.getByRole("link", { name: canoe.title, exact: true }).click();
    await heading(canoe);
    await page.waitForFunction(alt => Array.from(document.images).some(img =>
      img.alt === alt && img.naturalWidth > 0), canoe.dossier.photos[0].alt);
    await page.locator(".detail-photo figcaption").getByRole("link", { name: "CC BY-NC 2.0" }).waitFor();
    const canoeVideo = page.getByRole("list", { name: "Видео", exact: true }).getByRole("button", { name: "Смотреть в карточке" });
    await canoeVideo.click();
    assert.equal(await page.locator(".media-player").getAttribute("src"), "https://www.youtube-nocookie.com/embed/6pf_Ukxbc94");
    await checkWidth();

    const pozas = records.get("suerre-pozas-guacimo-camp-4x4");
    await open("place/" + pozas.id);
    await heading(pozas);
    await page.locator(".route-map .leaflet-overlay-pane path").first().waitFor();
    const pozasMap = page.getByRole("region", { name: "Карта маршрута" });
    const pozasGpx = await exportText(pozasMap.getByRole("button", { name: "Скачать GPX", exact: true }));
    assert.equal((pozasGpx.match(/<trkpt /g) || []).length, atlas.lines[pozas.dossier.line].coords.length);
    assert.equal((pozasGpx.match(/<wpt /g) || []).length, pozas.dossier.stops.length);
    await checkWidth();

    const toro = records.get("bajos-tesoro-dinoland-roof-2");
    await open("place/" + toro.id);
    await heading(toro);
    const toroMap = page.getByRole("region", { name: "Карта маршрута" });
    const toroStage = toroMap.getByLabel("Участок на карте");
    await toroStage.selectOption("tesoro-dinoland-drive-osm");
    const toroGpx = await exportText(toroMap.getByRole("button", { name: "Скачать GPX", exact: true }));
    assert.equal((toroGpx.match(/<trkseg>/g) || []).length, 1);
    assert.equal((toroGpx.match(/<trkpt /g) || []).length, atlas.lines["tesoro-dinoland-drive-osm"].coords.length);
    await page.getByRole("link", { name: "Сухие горки", exact: true }).click();
    const slides = page.locator(".route-card").filter({
      has: page.locator('h3 a[href*="place/dinoland-pura-vida-dry-slide"]'),
    });
    await slides.locator(".card-activity .activity-land svg").waitFor();
    await checkWidth();

    await open("catalog?campSleep=roof");
    const circuit = records.get("lindora-overland-two-coasts-21");
    await page.getByRole("link", { name: "21 день между двумя побережьями" }).click();
    await heading(circuit);
    assert.equal(await page.locator(".stages > li").count(), circuit.days);
    const circuitMap = page.getByRole("region", { name: "Карта маршрута" });
    const circuitGpx = await exportText(circuitMap.getByRole("button", { name: "Скачать GPX", exact: true }));
    assert.equal((circuitGpx.match(/<wpt /g) || []).length, circuit.dossier.stops.length);
    assert.equal((circuitGpx.match(/<trk>/g) || []).length, 18);
    await checkWidth();
    await page.getByRole("button", { name: "Взять за основу поездки" }).click();
    await page.locator(".trip-day").last().waitFor();
    assert.equal(await page.locator(".trip-day").count(), 21);
    const firstDay = page.locator(".trip-day").first();
    await firstDay.getByRole("button", { name: "Карта дня" }).click();
    const firstDayGPX = await exportText(firstDay.getByRole("button", { name: "Скачать GPX", exact: true }));
    assert.equal((firstDayGPX.match(/<trk>/g) || []).length, 1);
    assert.equal((firstDayGPX.match(/<wpt /g) || []).length, 2);
    await checkWidth();
    await firstDay.getByRole("button", { name: "Скрыть карту" }).click();
    const sixthDay = page.locator(".trip-day").nth(5);
    await sixthDay.getByRole("button", { name: "Карта дня" }).click();
    const beachDay = await exportText(sixthDay.getByRole("button", { name: "Скачать точки GPX" }));
    assert(!beachDay.includes("<trk>") && beachDay.includes("<wpt "));
    await open("place/lindora-arenal-three-farms-4");
    await page.getByRole("button", { name: "Взять за основу поездки" }).click();
    const day3 = page.locator(".trip-day").nth(2);
    await day3.getByRole("button", { name: "Карта дня" }).click();
    const farmGPX = await exportText(day3.getByRole("button", { name: "Скачать GPX", exact: true }));
    assert.equal((farmGPX.match(/<trk>/g) || []).length, 2);
    await capture("arenal-day", day3);
    await day3.locator(".route-map-stops button").nth(2).click();
    await day3.locator(".leaflet-popup-content").getByText("Эль-Мильон", { exact: false }).waitFor();
    await checkWidth();
    await firstDay.locator(".trip-entry-actions select").first().selectOption("2");
    await day3.getByRole("button", { name: "Скачать точки GPX" }).waitFor();
    await page.reload();
    await day3.getByRole("button", { name: "Карта дня" }).click();
    const editedGPX = await exportText(day3.getByRole("button", { name: "Скачать точки GPX" }));
    assert(!editedGPX.includes("<trk>") && editedGPX.includes("Natural Camping"));
    await checkWidth();

    assert.deepEqual(errors, []);
    const roof = records.get("las-trillizas-roofcamp");
    await open("place/" + roof.id);
    await heading(roof);
    await page.waitForFunction(() => Array.from(document.images).some(img =>
      img.src.endsWith("/trillizas-roof-illustration.jpg") && img.naturalWidth > 0));
    await page.locator(".detail-photo figcaption").getByText("Иллюстрация снаряжения · ImageGen").waitFor();
    await page.locator(".route-map-stops button").last().waitFor();
    assert.equal(await page.locator(".route-map-stops button").count(), roof.dossier.stops.length);
    const roofClip = page.getByRole("list", { name: "Видео", exact: true }).locator("li")
      .filter({ has: page.locator('a[href*="GLr-xzs1mzQ"]') });
    assert.equal(await roofClip.locator(".media-poster").getAttribute("src"),
      "https://i.ytimg.com/vi/GLr-xzs1mzQ/mqdefault.jpg");
    await roofClip.getByRole("button", { name: "Смотреть в карточке" }).click();
    assert.equal(await page.locator(".media-player").getAttribute("src"), "https://www.youtube-nocookie.com/embed/GLr-xzs1mzQ");
    await checkWidth();

    const chiquita = records.get("talamanca-playa-chiquita-path");
    await open("place/" + chiquita.id);
    await heading(chiquita);
    await page.waitForFunction(() => Array.from(document.images).some(img =>
      img.src.endsWith("/playa-chiquita-velazquez.jpg") && img.naturalWidth > 0));
    await page.locator(".detail-photo figcaption").getByRole("link", { name: "Manuel Velazquez" }).waitFor();
    await checkWidth();

    const mosqueritos = records.get("mosqueritos-dota-lake-camp");
    await open("place/" + mosqueritos.id);
    await heading(mosqueritos);
    await page.locator(".route-map-stops button").last().waitFor();
    assert.equal(await page.locator(".route-map-stops button").count(), 2);
    await page.locator(".route-map .leaflet-overlay-pane path").first().waitFor();
    await checkWidth();

    const bocas = records.get("sixaola-bocas-colon-bastimentos-family-5");
    await open("expeditions?country=pa&region=bocas&duration=five&detail=line");
    await page.getByRole("link", { name: bocas.title, exact: true }).click();
    await heading(bocas);
    await page.waitForFunction(() => Array.from(document.images).some(img =>
      img.src.endsWith("/bocas-zapatilla.jpg") && img.naturalWidth > 0));
    const bocasMap = page.getByRole("region", { name: "Карта маршрута" });
    await bocasMap.getByLabel("Участок на карте").selectOption("bocas-lancha-osm");
    assert.equal(await bocasMap.locator(".route-map-stops li").count(), 2);
    assert.equal(await bocasMap.locator(".route-map-stops .activity-water svg").count(), 2);
    const boatPoints = await exportText(bocasMap.getByRole("button", { name: "Скачать точки GPX" }));
    assert.equal((boatPoints.match(/<wpt /g) || []).length, 2);
    assert(!boatPoints.includes("<trk>"));
    assert.equal(await bocasMap.getByRole("link", { name: /пассажирская линия на Колон/ }).getAttribute("href"),
      "https://www.openstreetmap.org/way/30741053");
    await checkWidth();

    const ferryBocas = records.get("bocas-almirante-isla-colon-car-ferry");
    await open("place/" + ferryBocas.id);
    await heading(ferryBocas);
    const vimeo = page.locator(".media-section li").filter({
      has: page.getByRole("link", { name: "Ferry Bocas · Viaja a Bocas en el Ferry", exact: true }),
    });
    await vimeo.getByRole("button", { name: "Смотреть в карточке" }).click();
    await vimeo.locator('iframe[src^="https://player.vimeo.com/video/226641308"]').waitFor({ state: "attached" });
    await checkWidth();

    await open("place/bocas-carenero-escuela-del-mar-surf");
    const carenero = page.locator(".media-section li").filter({
      has: page.getByRole("link", { name: "Momentos Pura Vida · сёрфинг у Каренеро", exact: true }),
    });
    await carenero.getByRole("button", { name: "Смотреть в карточке" }).click();
    await carenero.locator('video[src^="https://video.wixstatic.com/video/"][controls]').waitFor({ state: "attached" });
    await checkWidth();

    await open("place/monteverde-savia-ficus-nightfall");
    await page.getByRole("link", { name: "Hotel Belmar · Facebook", exact: true }).waitFor();
    await checkWidth();

    const dota = records.get("dota-coffee-poceron-glamping-2");
    await open("expeditions?region=mountains&activity=glamping&duration=two&detail=line");
    await page.getByRole("link", { name: dota.title, exact: true }).click();
    await heading(dota);
    await page.waitForFunction(() => Array.from(document.images).some(img =>
      img.src.endsWith("/outings-dota-hills.jpg") && img.naturalWidth > 0));
    const dotaMap = page.getByRole("region", { name: "Карта маршрута" });
    await dotaMap.getByLabel("Участок на карте").selectOption("dota-providencia-poceron-osm-road");
    const dotaGpx = await exportText(dotaMap.getByRole("button", { name: "Скачать GPX", exact: true }));
    assert.equal((dotaGpx.match(/<wpt /g) || []).length, 2);
    assert.equal((dotaGpx.match(/<trkpt /g) || []).length, atlas.lines["dota-providencia-poceron-osm-road"].coords.length);
    await checkWidth();

    await open("place/mastatal-salto-el-indio-7");
    await page.getByText("Частный проход с местной командой", { exact: true }).waitFor();
    const indioMap = page.getByRole("region", { name: "Карта маршрута" });
    const indioGpx = await exportText(indioMap.getByRole("button", { name: "Скачать точки GPX" }));
    assert.equal((indioGpx.match(/<wpt /g) || []).length, 1);
    assert(!indioGpx.includes("<trk>"));
    await checkWidth();

    await open("place/uvita-kura-adults-forest-bay");
    const kuraPosts = page.getByRole("link", { name: "Kurà Boutique Hotel · Instagram", exact: true });
    await kuraPosts.first().waitFor();
    assert.equal(await kuraPosts.count(), 3);
    await checkWidth();

    const riverTrip = records.get("tablillas-solentiname-el-castillo-7");
    await open("expeditions?country=ni&region=rio-san-juan&duration=seven&activity=border");
    await page.getByRole("link", { name: riverTrip.title, exact: true }).click();
    await heading(riverTrip);
    await page.waitForFunction(() => Array.from(document.images).some(img =>
      img.src.endsWith("/riosanjuan-solentiname-lake.jpg") && img.naturalWidth > 0));
    const sanJuanMap = page.getByRole("region", { name: "Карта маршрута" });
    await sanJuanMap.getByLabel("Участок на карте").selectOption("riosanjuan-castillo-ferry-osm");
    const sanJuanGpx = await exportText(sanJuanMap.getByRole("button", { name: "Скачать точки GPX" }));
    assert.equal((sanJuanGpx.match(/<wpt /g) || []).length, 3);
    assert(!sanJuanGpx.includes("<trk>"));
    assert.equal(await page.locator(".stages li").count(), 7);
    await checkWidth();

    const gulfExpedition = records.get("golfo-dulce-sea-kayak-lodge-expedition-8");
    await open("expeditions?region=south&activity=kayak&duration=long");
    await page.getByRole("link", { name: gulfExpedition.title, exact: true }).click();
    await heading(gulfExpedition);
    const gulfMap = page.getByRole("region", { name: "Карта маршрута" });
    const gulfDays = gulfMap.getByLabel("Участок на карте");
    await gulfMap.locator(".leaflet-marker-pane .route-map-marker").first().waitFor();
    await gulfDays.selectOption("day-6");
    assert.equal(await gulfMap.locator(".route-map-stops li").count(), 3);
    assert.equal(await gulfMap.locator(".leaflet-marker-pane .route-map-marker").count(), 3);
    assert.equal(await gulfMap.locator(".leaflet-overlay-pane path").count(), 0);
    const gulfDayGpx = await exportText(gulfMap.getByRole("button", { name: "Скачать точки GPX" }));
    assert.equal((gulfDayGpx.match(/<wpt /g) || []).length, 3);
    assert(!gulfDayGpx.includes("<trk>") && gulfDayGpx.includes("Могос"));
    await gulfDays.selectOption("");
    assert.equal(await gulfMap.locator(".leaflet-marker-pane .route-map-marker").count(), gulfExpedition.dossier.stops.length);
    await checkWidth();
    const carara = records.get("carara");
    await open("place/carara");
    await heading(carara);
    const cararaMap = page.getByRole("region", { name: "Карта маршрута" });
    const cararaChoice = cararaMap.getByLabel("Вариант на карте");
    const cararaDownload = cararaMap.getByRole("button", { name: "Скачать GPX", exact: true });
    const combinedCarara = await exportText(cararaDownload);
    assert.equal((combinedCarara.match(/<trk>/g) || []).length, 2);
    const lagoon = "carara-laguna-osm-segment";
    await cararaChoice.selectOption(lagoon);
    const cararaLagoon = await exportText(cararaDownload);
    assert.equal((cararaLagoon.match(/<trk>/g) || []).length, 1);
    assert.equal((cararaLagoon.match(/<trkpt /g) || []).length, atlas.lines[lagoon].coords.length);
    assert.equal(await cararaMap.locator(".route-map-stops li").count(), 2);
    await checkWidth();

    const sarchi = records.get("sarchi-square-factory-walk");
    await open("place/" + sarchi.id);
    await heading(sarchi);
    const sarchiMap = page.getByRole("region", { name: "Карта маршрута" });
    const sarchiGpx = await exportText(sarchiMap.getByRole("button", { name: "Скачать GPX", exact: true }));
    assert.equal((sarchiGpx.match(/<wpt /g) || []).length, 3);
    assert.equal((sarchiGpx.match(/<trkpt /g) || []).length, atlas.lines[sarchi.dossier.line].coords.length);
    await page.locator(".detail-photo figcaption a").first().waitFor();
    await checkWidth();

    await open("sources?posts=1&collection=apify&format=video");
    const postFormat = library.getByRole("combobox", { name: "Формат публикации" });
    await postFormat.waitFor();
    for (const format of ["video", "carousel", "photo", "post"]) {
      if (format !== "video") await postFormat.selectOption(format);
      const count = atlas.social.postIndex.filter(post => post.format === format).length;
      await countPosts(count);
      assert.equal(await postFormat.inputValue(), format);
      await checkWidth();
    }
    await open("catalog?activity=ebike&bikeAccess=park");
    const bikeType = page.getByRole("combobox", { name: "Условия для e-bike", exact: true });
    await page.locator('.route-card h3 a[href*="place/pinilla-arrugados"]').waitFor();
    assert.equal(await bikeType.inputValue(), "park");
    await bikeType.selectOption("tour");
    await page.locator('.route-card h3 a[href*="place/pinilla-arrugados"]').waitFor({ state: "detached" });
    await checkWidth();
    await open("place/catalinas-emtb-12");
    await page.locator(".bike-access.restricted").waitFor();
    assert.match(await page.locator(".bike-access.restricted").innerText(), /Danta Pass/);
    await checkWidth();
    await open("place/la-angelina-roja-11-mtb");
    await page.locator(".bike-access.park").waitFor();
    await capture("bike-access", page.locator(".bike-access.park"));
    await checkWidth();
    await open("place/jaco-best-western-day-pass");
    await page.getByText(/₡123 000 в будни/).first().waitFor();
    assert(await page.locator('a[href*="bestwesternjacobeach.com/es/offers/pase-diario"]').count());
    await checkWidth();
    await open("catalog?campSleep=roof&outing=emtb&outingMax=30");
    await page.locator(".outing-preview").first().waitFor();
    assert.equal(await page.locator(".outing-filters select").first().inputValue(), "emtb");
    const outingBike = page.getByRole("combobox", { name: "Условия поездки на e-bike" });
    await outingBike.selectOption("park");
    await page.locator('.route-card h3 a[href*="place/avellanas-camp"]').waitFor();
    await capture("bike-camps", page.locator(".outing-filters").first());
    await page.locator(".outing-filters select").first().selectOption("hiking");
    await outingBike.waitFor({ state: "detached" });
    assert(!page.url().includes("outingBike="));
    await checkWidth();

    await open("catalog?campSleep=roof&campFire=allowed&driveMax=120&outing=hiking&outingMax=15&outingMinKm=7&outingMaxKm=8&date=2026-12-18");
    const irazuLink = page.locator('.route-card h3 a[href*="place/retos-irazu"]');
    await irazuLink.waitFor();
    assert.match(await page.locator(".outing-preview").first().innerText(), /Из лагеря/);
    await checkWidth();
    await irazuLink.click();
    const outingPanel = page.locator(".camp-outings");
    await outingPanel.waitFor();
    const routeNames = outingPanel.locator(".outing-description > a");
    assert.equal(await routeNames.count(), 1);
    assert.equal(await routeNames.first().innerText(), records.get("prusia-el-roble-loop-75").title);
    const navHref = new URL(await outingPanel.locator(".outing-road a").first().getAttribute("href"));
    assert.equal(navHref.searchParams.get("origin"), records.get("retos-irazu").dossier.stops.find(s => s.point === "retos-camp-entry").coords.join(","));
    assert.equal(navHref.searchParams.get("destination"), records.get("prusia").dossier.stops.find(s => s.point === "prusia-entry").coords.join(","));
    await outingPanel.getByLabel("Занятие", {exact:true}).selectOption("ebike");
    await outingPanel.getByText(/Подходящих вариантов/).waitFor();
    await outingPanel.getByLabel("Занятие", {exact:true}).selectOption("hiking");
    await checkWidth();
    await capture("camp-outing", outingPanel);
    await outingPanel.getByRole("button", { name: "План на 2 дня" }).first().click();
    await page.locator(".trip-day").last().waitFor();
    assert.equal(await page.locator(".trip-day").count(), 2);
    await page.reload();
    await page.locator(".trip-day").last().waitFor();
    assert.equal(await page.getByLabel("Дата начала").inputValue(), "2026-12-18");
    assert.match(await page.locator(".trip-day").first().locator("textarea").inputValue(), /Retos del Irazú/);
    assert.match(await page.locator(".trip-day").last().locator("textarea").inputValue(), /в одну сторону/);
    const weekendPlan = await exportText(page.getByRole("button", {name:"Скачать план"}));
    assert(weekendPlan.includes("Retos del Irazú") && weekendPlan.includes("в одну сторону"));
    const weekendTracks = await exportText(page.getByRole("button", {name:"Скачать GPX поездки"}));
    assert(weekendTracks.includes("<wpt ") && weekendTracks.includes("<trkseg>"));
    await checkWidth();
    assert.deepEqual(errors, []);
    console.log(width + " px: catalog, media, route and stage GPX, published sources and access notices passed.");
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.ATLAS_CHROMIUM_EXECUTABLE });
try {
  for (const width of [1440, 393]) await checkViewport(browser, width);
} finally {
  await browser.close();
}
