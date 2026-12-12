import { fold, postTopics } from "./catalog.js";
import { encodeCsv } from "./csv.js";

export const formatLabels = { video: "Видео", photo: "Фото", carousel: "Карусель", post: "Формат не указан" };

export const collections = {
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

export function postCsv(posts, atlas, baseUrl) {
  const profiles = new Map(atlas.social.profiles.map(p => [p.url, p.name]));
  const places = new Map(atlas.records.map(r => [r.id, r.title]));
  return encodeCsv([
    "Соцсеть", "Публикация", "Источник", "Автор из рейтинга", "Профили", "Дата публикации",
    "Другая дата в реестре", "Прямая ссылка проверена", "Формат", "Подпись в Apify",
    "Темы", "По чему найдены темы", "Название", "Описание источника", "Места и маршруты", "Карточки", "Автор вне рейтинга", "Автор сверен",
    "Идея по теме", "Предложенный маршрут", "Почему предложили", "Проверка идеи",
    "Страница с упоминанием", "Упоминание проверено",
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
    ];
  }));
}
