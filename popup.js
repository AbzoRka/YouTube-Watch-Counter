let currentTab = 'video';
let sortMode = 'time'; // 'time' или 'recent'
let searchQuery = '';
let isFirstRender = true;

function getDateKey(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatTime(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) return `${hours} ч ${minutes} мин`;
  if (minutes > 0) return `${minutes} мин ${seconds} сек`;
  return `${seconds} сек`;
}

function formatLastWatched(timestamp) {
  if (!timestamp) return 'Дата просмотра не записана';
  const date = new Date(timestamp);
  return 'Последний просмотр: ' + date.toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

async function fetchMissingTitles(videos, items) {
  let updated = false;
  const host = 'https://youtube.com';

  const tasks = videos
    .filter((v) => v.needsTitle)
    .map(async (v) => {
      try {
        const videoUrl = v.type === 'short' ? `${host}/shorts/${v.id}` : `${host}/watch?v=${v.id}`;
        const apiUrl = `${host}/oembed?url=${encodeURIComponent(videoUrl)}&format=json`;
        const resp = await fetch(apiUrl);
        if (!resp.ok) {
          items[v.id] = { seconds: v.sec, title: `Недоступное видео (${v.id})`, type: v.type, updatedAt: v.updatedAt || Date.now() };
          updated = true;
          return;
        }
        const data = await resp.json();
        if (data && data.title) {
          items[v.id] = { seconds: v.sec, title: data.title, type: v.type, updatedAt: v.updatedAt || Date.now() };
          updated = true;
        }
      } catch (e) {}
    });

  await Promise.all(tasks);

  if (updated) {
    chrome.storage.local.set(items, () => loadStats(false));
  }
}

function loadStats(allowFetch = true) {
  chrome.storage.local.get(null, (items) => {
    const listEl = document.getElementById('video-list');
    if (!listEl) return;

    let totalSeconds = 0;
    const allTabItems = [];
    const allForFetch = [];

    const todayKey = getDateKey(0);
    const yesterdayKey = getDateKey(-1);

    const daily = items._dailyStats;
    const todaySeconds = (daily && daily.date === todayKey) ? (daily[currentTab] || 0) : 0;

    // Проверяем серию и рекорд серии
    const streak = items._streakData;
    let activeStreak = 0;
    let bestStreak = streak?.bestCount || 0;
    if (streak && (streak.lastDate === todayKey || streak.lastDate === yesterdayKey)) {
      activeStreak = streak.count || 0;
    }
    bestStreak = Math.max(bestStreak, activeStreak);

    const streakEl = document.getElementById('streak-badge');
    if (streakEl) {
      streakEl.textContent = `Серия: ${activeStreak} дн.`;
      streakEl.title = `Рекорд серии: ${bestStreak} дн.`;
    }

    for (const [id, val] of Object.entries(items)) {
      if (id === '_dailyStats' || id === '_streakData') continue;

      const sec = typeof val === 'number' ? val : (val?.seconds || 0);
      const itemType = (typeof val === 'object' && val?.type) ? val.type : 'video';
      const updatedAt = (typeof val === 'object' && val?.updatedAt) ? val.updatedAt : 0;
      const rawTitle = typeof val === 'object' && val?.title ? val.title : '';
      const needsTitle = !rawTitle || rawTitle === id || rawTitle.startsWith('Видео (');
      const displayTitle = needsTitle ? 'Загрузка названия...' : rawTitle;

      if (sec >= 5) {
        allForFetch.push({ id, sec, title: displayTitle, type: itemType, updatedAt, needsTitle });
        if (itemType === currentTab) {
          totalSeconds += sec;
          allTabItems.push({ id, sec, title: displayTitle, type: itemType, updatedAt });
        }
      }
    }

    // Присваиваем постоянные места рейтинга по общему времени просмотра
    allTabItems.sort((a, b) => b.sec - a.sec);
    allTabItems.forEach((item, index) => {
      item.rank = index + 1;
    });

    // Если выбран режим "Недавние", сортируем по времени последнего просмотра
    if (sortMode === 'recent') {
      allTabItems.sort((a, b) => b.updatedAt - a.updatedAt);
    }

    const filteredItems = searchQuery
      ? allTabItems.filter((item) => item.title.toLowerCase().includes(searchQuery))
      : allTabItems;

    const finalTodaySeconds = Math.min(todaySeconds, totalSeconds);
    const todayEl = document.getElementById('today-time');
    const totalTimeEl = document.getElementById('total-time');
    const totalVideosEl = document.getElementById('total-videos');

    if (todayEl) todayEl.textContent = formatTime(finalTodaySeconds);
    if (totalTimeEl) totalTimeEl.textContent = formatTime(totalSeconds);
    if (totalVideosEl) totalVideosEl.textContent = allTabItems.length;

    if (filteredItems.length === 0) {
      const emptyMsg = searchQuery
        ? 'Ничего не найдено по вашему запросу.'
        : (currentTab === 'video' ? 'Пока нет видео с просмотром от 5 секунд.' : 'Пока нет Shorts с просмотром от 5 секунд.');
      listEl.innerHTML = `<div style="color:#777; text-align:center; padding:15px;">${emptyMsg}</div>`;
    } else {
      const scrollPos = listEl.scrollTop;
      listEl.innerHTML = '';

      const host = 'https://youtube.com';
      filteredItems.slice(0, 60).forEach((v) => {
        const a = document.createElement('a');
        a.className = 'video-item';
        a.href = v.type === 'short' ? `${host}/shorts/${v.id}` : `${host}/watch?v=${v.id}`;
        a.target = '_blank';
        a.title = `${v.title}\n${formatLastWatched(v.updatedAt)}`;

        const rankClass = v.rank <= 3 ? `top-${v.rank}` : '';
        a.innerHTML = `
          <div class="video-rank ${rankClass}">${v.rank}</div>
          <div class="video-info">
            <div class="video-title">${v.title}</div>
            <div class="video-time">${formatTime(v.sec)}</div>
          </div>
        `;
        listEl.appendChild(a);
      });

      listEl.scrollTop = scrollPos;
    }

    if (allowFetch && isFirstRender && allForFetch.some((v) => v.needsTitle)) {
      isFirstRender = false;
      fetchMissingTitles(allForFetch, items);
    }
  });
}

document.getElementById('tab-video')?.addEventListener('click', () => {
  currentTab = 'video';
  document.getElementById('tab-video')?.classList.add('active');
  document.getElementById('tab-short')?.classList.remove('active');
  const timeLabel = document.getElementById('time-label');
  const countLabel = document.getElementById('count-label');
  const listTitle = document.getElementById('list-title');
  if (timeLabel) timeLabel.textContent = 'Всего видео';
  if (countLabel) countLabel.textContent = 'Видео в базе';
  if (listTitle) listTitle.textContent = 'Топ видео';
  loadStats(false);
});

document.getElementById('tab-short')?.addEventListener('click', () => {
  currentTab = 'short';
  document.getElementById('tab-short')?.classList.add('active');
  document.getElementById('tab-video')?.classList.remove('active');
  const timeLabel = document.getElementById('time-label');
  const countLabel = document.getElementById('count-label');
  const listTitle = document.getElementById('list-title');
  if (timeLabel) timeLabel.textContent = 'Всего Shorts';
  if (countLabel) countLabel.textContent = 'Shorts в базе';
  if (listTitle) listTitle.textContent = 'Топ Shorts';
  loadStats(false);
});

document.getElementById('sort-btn')?.addEventListener('click', () => {
  sortMode = sortMode === 'time' ? 'recent' : 'time';
  const sortBtn = document.getElementById('sort-btn');
  if (sortBtn) {
    sortBtn.textContent = sortMode === 'time' ? 'По времени' : 'Недавние';
  }
  loadStats(false);
});

document.getElementById('search-input')?.addEventListener('input', (e) => {
  searchQuery = e.target.value.trim().toLowerCase();
  loadStats(false);
});

const REFRESH_MS = 5000;
let lastCycleIndex = Math.floor(Date.now() / REFRESH_MS);

function tickTimer() {
  const bar = document.getElementById('timer-bar');
  const text = document.getElementById('timer-text');

  const now = Date.now();
  const currentCycleIndex = Math.floor(now / REFRESH_MS);
  const elapsed = now % REFRESH_MS;

  if (currentCycleIndex !== lastCycleIndex) {
    lastCycleIndex = currentCycleIndex;
    loadStats(false);
  }

  const remainingRatio = Math.max(0, 1 - elapsed / REFRESH_MS);
  const remainingSec = Math.ceil((REFRESH_MS - elapsed) / 1000);

  if (bar) bar.style.transform = `scaleX(${remainingRatio})`;
  if (text) text.textContent = `${remainingSec} с`;

  requestAnimationFrame(tickTimer);
}

loadStats(true);
requestAnimationFrame(tickTimer);
