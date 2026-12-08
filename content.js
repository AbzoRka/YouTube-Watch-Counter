function formatTime(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours} ч ${minutes} мин ${seconds} сек`;
  }
  return `${minutes} мин ${seconds} сек`;
}

function formatShortTime(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours} ч ${minutes} мин`;
  }
  if (minutes > 0) {
    return `${minutes} мин ${seconds} сек`;
  }
  return `${seconds} сек`;
}

function getDateKey(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getSeconds(entry) {
  if (typeof entry === 'number') return entry;
  if (entry && typeof entry.seconds === 'number') return entry.seconds;
  return 0;
}

function cleanYouTubeTitle(rawTitle, fallbackId) {
  if (!rawTitle) return fallbackId;
  const cleaned = rawTitle
    .replace(/^\(\d+\)\s*/, '')
    .replace(/\s*-\s*YouTube$/i, '')
    .trim();
  if (!cleaned || cleaned === 'YouTube') return fallbackId;
  return cleaned;
}

function getActiveVideoElement() {
  const videos = Array.from(document.querySelectorAll('video'));
  if (!videos.length) return null;

  const playing = videos.find((v) => !v.paused && !v.ended && v.readyState > 2 && v.src);
  if (playing) return playing;

  return document.querySelector('#movie_player video') || videos[0];
}

function getOrCreateMainBadge() {
  let badge = document.getElementById('yt-watch-counter-badge');
  const target = document.querySelector('#above-the-fold #title') || document.querySelector('#below');
  if (!target) return null;

  if (!badge) {
    badge = document.createElement('div');
    badge.id = 'yt-watch-counter-badge';
    badge.style.cssText = `
      display: inline-block;
      margin-top: 8px;
      padding: 6px 12px;
      border-radius: 8px;
      background-color: rgba(62, 166, 255, 0.15);
      color: #3ea6ff;
      font-size: 13px;
      font-weight: 500;
      font-family: Roboto, Arial, sans-serif;
    `;
    target.appendChild(badge);
  } else if (!target.contains(badge)) {
    target.appendChild(badge);
  }
  return badge;
}

function getOrCreateShortsBadge() {
  let badge = document.getElementById('yt-shorts-counter-badge');
  if (!badge) {
    badge = document.createElement('div');
    badge.id = 'yt-shorts-counter-badge';
    badge.style.cssText = `
      position: fixed;
      top: 72px;
      right: 24px;
      z-index: 9999;
      padding: 6px 12px;
      border-radius: 8px;
      background-color: rgba(15, 15, 15, 0.85);
      border: 1px solid rgba(62, 166, 255, 0.4);
      color: #3ea6ff;
      font-size: 13px;
      font-weight: 500;
      font-family: Roboto, Arial, sans-serif;
      backdrop-filter: blur(4px);
    `;
    document.body.appendChild(badge);
  }
  return badge;
}

function extractVideoInfo(href) {
  if (!href) return null;
  try {
    const url = new URL(href, window.location.origin);
    if (url.searchParams.has('list') && url.searchParams.has('start_radio')) {
      return null;
    }
    if (url.pathname === '/watch') {
      const id = url.searchParams.get('v');
      return id ? { id, type: 'video' } : null;
    }
    if (url.pathname.startsWith('/shorts/')) {
      const id = url.pathname.split('/')[2];
      return id ? { id, type: 'short' } : null;
    }
  } catch (e) {
    return null;
  }
  return null;
}
function updateVideoCards() {
  if (!chrome.runtime?.id) return;

  const headings = document.querySelectorAll('h3, #video-title');
  if (!headings.length) return;

  const items = [];
  const ids = new Set();

  headings.forEach((heading) => {
    if (heading.closest('ytd-video-preview')) return;

    const link = heading.tagName === 'A' ? heading : heading.querySelector('a[href*="/watch?v="], a[href*="/shorts/"]');
    if (!link) return;

    const info = extractVideoInfo(link.getAttribute('href'));
    const cardTitle = link.getAttribute('title') || link.textContent?.trim();

    if (info) {
      items.push({ heading, id: info.id, type: info.type, cardTitle });
      ids.add(info.id);
    }
  });

  if (!ids.size) return;

  try {
    chrome.storage.local.get(Array.from(ids), (data) => {
      if (chrome.runtime.lastError) return;

      items.forEach(({ heading, id, type, cardTitle }) => {
        const entry = data[id];
        const watched = getSeconds(entry);
        const parent = heading.parentElement;
        if (!parent) return;

        if (watched > 0) {
          const savedTitle = typeof entry === 'object' ? entry.title : '';
          const savedType = typeof entry === 'object' ? entry.type : '';
          const needTitleUpdate = cardTitle && cardTitle !== id && (!savedTitle || savedTitle === id);
          const needTypeUpdate = !savedType;

          if (needTitleUpdate || needTypeUpdate) {
            chrome.storage.local.set({
              [id]: {
                seconds: watched,
                title: needTitleUpdate ? cardTitle : (savedTitle || id),
                type: savedType || type,
                updatedAt: entry?.updatedAt || 0
              }
            });
          }
        }

        let tag = parent.querySelector('.yt-watch-card-badge');

        if (watched < 5) {
          if (tag) tag.remove();
          return;
        }

        if (!tag) {
          tag = document.createElement('div');
          tag.className = 'yt-watch-card-badge';
          tag.style.cssText = `
            display: inline-block;
            margin-top: 4px;
            margin-bottom: 2px;
            padding: 2px 6px;
            border-radius: 4px;
            background-color: rgba(62, 166, 255, 0.18);
            color: #3ea6ff;
            font-size: 12px;
            font-weight: 500;
            font-family: Roboto, Arial, sans-serif;
            width: fit-content;
          `;
          heading.insertAdjacentElement('afterend', tag);
        }

        const newText = `Просмотрено: ${formatShortTime(watched)}`;
        if (tag.textContent !== newText) {
          tag.textContent = newText;
        }
      });
    });
  } catch (e) {}
}

let lastTickTime = Date.now();

const mainLoop = setInterval(() => {
  if (!chrome.runtime?.id) {
    clearInterval(mainLoop);
    const badge = document.getElementById('yt-watch-counter-badge');
    if (badge) {
      badge.textContent = 'Расширение обновлено — обновите страницу (F5)';
    }
    return;
  }

  const now = Date.now();
  const deltaSec = Math.floor((now - lastTickTime) / 1000);
  if (deltaSec < 1) return;
  lastTickTime = now;

  const isWatchPage = window.location.pathname.startsWith('/watch');
  const isShortsPage = window.location.pathname.startsWith('/shorts/');

  if (!isShortsPage) {
    const oldShortsBadge = document.getElementById('yt-shorts-counter-badge');
    if (oldShortsBadge) oldShortsBadge.remove();
  }

  let currentId = null;
  let currentType = 'video';

  if (isWatchPage) {
    const urlParams = new URLSearchParams(window.location.search);
    currentId = urlParams.get('v');
    currentType = 'video';
  } else if (isShortsPage) {
    currentId = window.location.pathname.split('/')[2] || null;
    currentType = 'short';
  }

  if (currentId) {
    const video = getActiveVideoElement();
    const badge = isWatchPage ? getOrCreateMainBadge() : getOrCreateShortsBadge();

    if (video && badge) {
      try {
        chrome.storage.local.get([currentId, '_dailyStats', '_streakData'], (result) => {
          if (chrome.runtime.lastError) return;
          const existing = result[currentId];
          let watchedSeconds = getSeconds(existing);
          const lastUpdated = typeof existing === 'object' && existing?.updatedAt ? existing.updatedAt : 0;

          const h1Title = isWatchPage
            ? document.querySelector('#above-the-fold #title h1')?.textContent?.trim()
            : document.querySelector('ytd-reel-video-renderer[is-active] h2')?.textContent?.trim();
          const tabTitle = cleanYouTubeTitle(document.title, currentId);
          const savedTitle = typeof existing === 'object' ? existing.title : '';

          const finalTitle =
            (h1Title && h1Title !== currentId ? h1Title : '') ||
            (tabTitle && tabTitle !== currentId ? tabTitle : '') ||
            (savedTitle && savedTitle !== currentId ? savedTitle : '') ||
            currentId;

          const currentNow = Date.now();
          const todayKey = getDateKey(0);
          const yesterdayKey = getDateKey(-1);

          let daily = result._dailyStats || { date: todayKey, video: 0, short: 0 };
          if (daily.date !== todayKey) {
            daily = { date: todayKey, video: 0, short: 0 };
          }

          let streak = result._streakData || { count: 0, bestCount: 0, lastDate: '' };

          if (!video.paused && !video.ended && video.readyState > 2) {
            if (currentNow - lastUpdated >= 900) {
              watchedSeconds += 1;
              daily[currentType] = (daily[currentType] || 0) + 1;

              // Обновляем серию и рекорд серии
              if (streak.lastDate !== todayKey) {
                const nextCount = streak.lastDate === yesterdayKey ? (streak.count || 0) + 1 : 1;
                const nextBest = Math.max(streak.bestCount || 0, nextCount);
                streak = { count: nextCount, bestCount: nextBest, lastDate: todayKey };
              } else if ((streak.bestCount || 0) < (streak.count || 0)) {
                streak.bestCount = streak.count;
              }

              chrome.storage.local.set({
                [currentId]: {
                  seconds: watchedSeconds,
                  title: finalTitle,
                  type: currentType,
                  updatedAt: currentNow
                },
                _dailyStats: daily,
                _streakData: streak
              });
            }
          } else if (watchedSeconds > 0 && ((finalTitle !== currentId && savedTitle !== finalTitle) || !existing?.type)) {
            chrome.storage.local.set({
              [currentId]: {
                seconds: watchedSeconds,
                title: finalTitle,
                type: existing?.type || currentType,
                updatedAt: lastUpdated
              }
            });
          }

          badge.textContent = isWatchPage
            ? `Вы смотрели это видео: ${formatTime(watchedSeconds)}`
            : `Shorts: ${formatTime(watchedSeconds)}`;
        });
      } catch (e) {}
    }
  }

  updateVideoCards();
}, 1000);
