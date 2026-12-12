import { postTopics } from "./catalog.js";
import { encodeCsv } from "./csv.js";

export const formatLabels = { video: "Видео", photo: "Фото", carousel: "Карусель", post: "Формат не указан" };

export const collections = {
  apify: ["Выборка Apify", post => post.hasText !== null],
  direct: ["Ссылки из профилей", post => Boolean(post.directChecked)],
  extra: ["Вне Apify", post => post.hasText === null],
  external: ["Автор не привязан", post => !post.profiles.length],
};

export function provenance(post) {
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
    "Темы", "По чему найдены темы", "Название", "Описание источника", "Места и маршруты", "Карточки",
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
    ];
  }));
}
