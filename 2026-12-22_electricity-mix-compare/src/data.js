// 데이터 불러오기: 필요한 파일만 받아 메모리에 캐시한다.
const cache = new Map();

async function getJSON(path) {
  if (cache.has(path)) return cache.get(path);
  const p = fetch(path).then((r) => {
    if (!r.ok) throw new Error(`${path} 응답 ${r.status}`);
    return r.json();
  });
  cache.set(path, p);
  try {
    return await p;
  } catch (e) {
    cache.delete(path); // 실패한 요청은 다시 시도할 수 있게 지운다
    throw e;
  }
}

export const loadMeta = () => getJSON('data/meta.json');
export const loadIndex = () => getJSON('data/index.json');
export const loadCountry = (code) => getJSON(`data/c/${encodeURIComponent(code)}.json`);
export const loadYear = (year) => getJSON(`data/y/${year}.json`);
