import { fold, postTopics } from "./catalog.js";
import { encodeCsv } from "./csv.js";

export const formatLabels = { video: "Видео", photo: "Фото", carousel: "Карусель", post: "Формат не указан" };

export const collections = {
  readable: ["Прямая проверка · текст открыт", post => post.access?.status === "read"],
  credited: ["Текст и автор из рейтинга", post => Boolean(post.access?.credited.length)],
  noCaption: ["Текст не получен при проверке", post => post.access && post.access.status !== "read"],
  newText: ["Текст открыт вне выборки текстов Apify", post => !post.hasText && post.access?.status === "read"],
  apify: ["Выборка Apify", post => post.hasText !== null],
  direct: ["Ссылки из профилей", post => Boolean(post.directChecked)],
  embedded: ["На сайтах и в статьях", post => Boolean(post.embedded)],
  extra: ["Вне Apify", post => post.hasText === null],
  external: ["Вне рейтинга авторов", post => !post.profiles.length],
};

// Shared links may carry tracking parameters or an optional Instagram username.
// A shortcode identifies the post even if the library has a different permalink.
export function postQuery(value) {
  const trimmed = value.trim();
  const match = trimmed.match(/^https?:\/\/(?:(?:www|m)\.)?instagram\.com\/(?:[\w.]+\/)?(?:p|reels?|tv)\/([\w-]{7,16})\/?(?:[?#].*)?$/i);
  return match ? match[1] : value;
}

export function matchesAuthor(item, term, directProfile, authors) {
  if (!term) return true;
  if (directProfile) return item.profiles.includes(directProfile);
  const external = item.externalAuthor;
  if (external && fold(`@${external.handle} ${external.url}`).includes(term)) return true;
  return item.profiles.some(url => fold(authors.get(url).name + " " + url).includes(term));
}

export function provenance(post) {
  if (post.externalAuthor) return "Подпись в Instagram · автор вне рейтинга";
  if (post.embedded && post.hasText === null && !post.directChecked) return "Ссылка со страницы источника";
  if (post.hasText === null) return post.directChecked ? "Ссылка из профиля" : "Автор не привязан к рейтингу";
  return post.directChecked ? "Apify и ссылка из профиля" : "Apify";
}

export function libraryPosts(social) {
  return [...social.postIndex, ...social.additionalPosts]
    .sort((a, b) => b.published.localeCompare(a.published));
}


const visibility = {
  read: "Текст открыт",
  symbols: "В подписи только символы",
  "caption-missing": "Текст не показан",
  "http-error": "Ошибка при открытии",
  "size-limit": "Страница превысила лимит чтения",
  unavailable: "Страница не открылась",
};

export function accessLabel(post) {
  if (!post.access) return "Прямая проверка ожидается";
  if (post.access.status !== "read") return visibility[post.access.status];
  if (!post.profiles.length) return "Текст открыт · вне рейтинга";
  if (!post.access.credited.length) return "Текст открыт · автор из рейтинга не подтверждён";
  return post.access.credited.length === post.profiles.length
    ? "Текст и авторство подтверждены" : "Текст открыт · подтверждена часть соавторов";
}

export function combinedTopics(post) {
  return [...new Set([...post.topics, ...(post.access?.topics || [])])];
}

export function profileCsv(profiles, sources) {
  return encodeCsv([
    "Соцсеть", "Место в рейтинге", "Название", "Профиль", "Подписчики", "Точность", "Дата замера", "Источник замера",
    "Категория", "Регион", "Ссылок в атласе", "Проверено ссылок", "Виден текст", "С текстом и авторством",
    "Последняя проверка", "Пример с авторством", "Постов с карточками", "В выборке Apify", "Текстов Apify",
    "Дата выборки", "Сайт", "Архив сайта", "Что показал профиль",
  ], profiles.map(p => [
    p.platform, p.rank, p.name, p.url, p.followers, p.precision === "round" ? "Округлено" : "Точное число",
    p.countChecked, p.countSource, p.category, p.zone, p.access.indexed, p.access.checked, p.access.texts,
    p.access.credited, p.access.lastCheck || p.profileNote?.checked, p.access.example, p.access.linked,
    p.apify?.count, p.apify?.texts, p.apify?.checked, sources[p.publisher?.site]?.url, sources[p.publisher?.archive]?.url,
    p.profileNote?.note,
  ]));
}

export function postCsv(posts, atlas, baseUrl) {
  const profiles = new Map(atlas.social.profiles.map(p => [p.url, p.name]));
  const places = new Map(atlas.records.map(r => [r.id, r.title]));
  return encodeCsv([
    "Соцсеть", "Публикация", "Источник", "Автор из рейтинга", "Профили", "Дата публикации",
    "Другая дата в реестре", "Прямая ссылка проверена", "Формат", "Подпись в Apify",
    "Темы", "По чему найдены темы", "Название", "Описание источника", "Места и маршруты", "Карточки", "Автор вне рейтинга", "Автор сверен",
    "Идея по теме", "Предложенный маршрут", "Почему предложили", "Проверка идеи",
    "Страница с упоминанием", "Упоминание проверено",
    "Проверка оригинала", "Прочитано по ссылке", "Подтверждённые авторы", "Темы открытой подписи",
  ], posts.map(post => {
    const source = atlas.sources[post.source];
    return [
      post.platform, post.url, provenance(post), post.profiles.map(url => profiles.get(url)).join(" | "),
      post.profiles.join(" | "), post.published, post.registryPublished, post.directChecked, formatLabels[post.format],
      post.hasText === null ? "Нет данных Apify" : post.hasText ? "Есть" : "Нет",
      post.topics.map(id => postTopics[id]).join(" | "),
      post.topics.length ? post.hasText === null ? "Описание источника" : "Подпись" : "",
      source?.title, source?.scope, post.places.map(id => places.get(id)).join(" | "),
      post.places.map(id => new URL("#place/" + id, baseUrl).href).join(" | "),
      post.externalAuthor?.url, post.externalAuthor?.checked,
      places.get(post.inspiration?.id),
      post.inspiration && new URL("#place/" + post.inspiration.id, baseUrl).href,
      post.inspiration?.note, post.inspiration?.checked,
      atlas.sources[post.embedded?.publisher]?.url, post.embedded?.checked,
      post.access?.checked, accessLabel(post), post.access?.credited.join(" | "),
      post.access?.topics.map(topic => postTopics[topic]).join(" | "),
    ];
  }));
}
