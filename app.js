/* 假面骑士图鉴 · 交互逻辑 */
(function () {
  'use strict';

  var WATCH_KEY = 'kr_watchlist_v1';

  var state = {
    era: 'all',
    query: '',
    sort: 'year-asc',
    productCat: 'all',
    drawerStatus: 'all'
  };

  var SERVER_KEY = 'kr_video_server_v1';

  // 追番清单：{ id: { status:'want|doing|done', at: timestamp } }
  var watchlist = loadWatchlist();

  function loadWatchlist() {
    try {
      var raw = localStorage.getItem(WATCH_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }

  function saveWatchlist() {
    try { localStorage.setItem(WATCH_KEY, JSON.stringify(watchlist)); } catch (e) {}
  }

  function watchCount() { return Object.keys(watchlist).length; }

  function statusLabel(s) {
    return { want: '想看', doing: '在看', done: '看完' }[s] || '想看';
  }

  var el = {
    seriesGrid: document.getElementById('seriesGrid'),
    eraIntro: document.getElementById('eraIntro'),
    emptyState: document.getElementById('emptyState'),
    eraTabs: document.getElementById('eraTabs'),
    searchInput: document.getElementById('searchInput'),
    sortSelect: document.getElementById('sortSelect'),
    picksGrid: document.getElementById('picksGrid'),
    rankingList: document.getElementById('rankingList'),
    productFilters: document.getElementById('productFilters'),
    productsGrid: document.getElementById('productsGrid'),
    modalOverlay: document.getElementById('modalOverlay'),
    modalBody: document.getElementById('modalBody'),
    modalClose: document.getElementById('modalClose'),
    menuToggle: document.getElementById('menuToggle'),
    navLinks: document.querySelector('.nav-links'),
    statTotal: document.getElementById('statTotal'),
    watchlistBtn: document.getElementById('watchlistBtn'),
    watchlistCount: document.getElementById('watchlistCount'),
    watchingTabCount: document.getElementById('watchingTabCount'),
    drawerOverlay: document.getElementById('drawerOverlay'),
    drawer: document.getElementById('watchlistDrawer'),
    drawerClose: document.getElementById('drawerClose'),
    drawerFilters: document.getElementById('drawerFilters'),
    drawerStats: document.getElementById('drawerStats'),
    drawerList: document.getElementById('drawerList'),
    drawerExport: document.getElementById('drawerExport'),
    drawerClear: document.getElementById('drawerClear'),
    videoLibBtn: document.getElementById('videoLibBtn'),
    videoLibCount: document.getElementById('videoLibCount'),
    videoLibOverlay: document.getElementById('videoLibOverlay'),
    videoLibDrawer: document.getElementById('videoLibDrawer'),
    videoLibClose: document.getElementById('videoLibClose'),
    videoLibInfo: document.getElementById('videoLibInfo'),
    videoLibList: document.getElementById('videoLibList'),
    globalVideoInput: document.getElementById('globalVideoInput'),
    videoPlayerOverlay: document.getElementById('videoPlayerOverlay'),
    videoPlayerTitle: document.getElementById('videoPlayerTitle'),
    videoPlayerClose: document.getElementById('videoPlayerClose'),
    localVideoPlayer: document.getElementById('localVideoPlayer'),
    videoPlayerMeta: document.getElementById('videoPlayerMeta'),
    serverUrlInput: document.getElementById('serverUrlInput'),
    serverSaveBtn: document.getElementById('serverSaveBtn'),
    serverStatus: document.getElementById('serverStatus'),
    serverHint: document.getElementById('serverHint')
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function eraName(era) { return ERAS[era] ? ERAS[era].name : ''; }

  function stars(rating) {
    if (!rating) return '';
    var n = Math.round(rating / 2);
    return '★'.repeat(n) + '☆'.repeat(5 - n);
  }

  // ---------- 本地视频库（IndexedDB，仅保存在本机） ----------
  var VIDEO_DB = 'kr_local_video_v1';
  var VIDEO_STORE = 'videos';
  var videoDB = null;
  var currentVideoUrl = null;

  function openVideoDB() {
    return new Promise(function (resolve, reject) {
      if (videoDB) return resolve(videoDB);
      if (!window.indexedDB) return reject(new Error('当前浏览器不支持本地存储'));
      var req = indexedDB.open(VIDEO_DB, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(VIDEO_STORE)) {
          db.createObjectStore(VIDEO_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = function () { videoDB = req.result; resolve(videoDB); };
      req.onerror = function () { reject(req.error || new Error('打开本地视频库失败')); };
    });
  }

  function idbPut(rec) {
    return openVideoDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(VIDEO_STORE, 'readwrite');
        tx.objectStore(VIDEO_STORE).put(rec);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error || new Error('保存失败')); };
        tx.onabort = function () { reject(tx.error || new Error('保存被中止')); };
      });
    });
  }

  function idbGet(id) {
    return openVideoDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var req = db.transaction(VIDEO_STORE, 'readonly').objectStore(VIDEO_STORE).get(id);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error || new Error('读取失败')); };
      });
    });
  }

  function idbGetAll() {
    return openVideoDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var req = db.transaction(VIDEO_STORE, 'readonly').objectStore(VIDEO_STORE).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error || new Error('读取失败')); };
      });
    });
  }

  function idbDelete(id) {
    return openVideoDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(VIDEO_STORE, 'readwrite');
        tx.objectStore(VIDEO_STORE).delete(id);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error || new Error('删除失败')); };
      });
    });
  }

  function fmtSize(bytes) {
    if (!bytes && bytes !== 0) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
    return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }

  // ---------- 家庭服务器（跨设备同步） ----------
  function getServerUrl() {
    try {
      var v = (localStorage.getItem(SERVER_KEY) || '').trim();
      return v.replace(/\/+$/, '');
    } catch (e) { return ''; }
  }

  function setServerUrl(v) {
    try { localStorage.setItem(SERVER_KEY, (v || '').trim().replace(/\/+$/, '')); } catch (e) {}
  }

  function serverApi(p) { return getServerUrl() + p; }

  function testServer() {
    var base = getServerUrl();
    if (!base) return Promise.reject(new Error('请先填写服务器地址'));
    if (!/^https?:\/\//.test(base)) return Promise.reject(new Error('地址需以 http:// 或 https:// 开头'));
    return fetch(serverApi('/api/health'), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error('服务返回格式异常');
        return j;
      });
  }

  function fetchRemoteVideos() {
    if (!getServerUrl()) return Promise.resolve([]);
    return fetch(serverApi('/api/videos'), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { return Array.isArray(j) ? j : []; })
      .catch(function () { return []; });
  }

  function uploadToServer(rec) {
    var base = getServerUrl();
    if (!base) { toast('请先在视频库里配置家庭服务器地址'); return Promise.reject(new Error('no server')); }
    toast('正在上传到家庭服务器…');
    var riderId = RIDERS.some(function (x) { return x.id === rec.id; }) ? rec.id : '';
    return fetch(serverApi('/api/upload?id=' + encodeURIComponent(rec.id)), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent(rec.name || 'video.mp4'),
        'X-File-Type': rec.type || 'video/mp4',
        'X-Rider-Id': riderId
      },
      body: rec.blob
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) {
      if (!j || !j.ok) throw new Error('上传返回异常');
      toast('已同步到家庭服务器，换设备也能看');
      refreshVideoUI();
      return j;
    }).catch(function (err) {
      toast('上传失败：' + ((err && err.message) || '无法连接服务器'));
      throw err;
    });
  }

  function uploadLocalToServer(id) {
    idbGet(id).then(function (rec) {
      if (!rec) { toast('本地视频不存在'); return; }
      uploadToServer(rec);
    }).catch(function () { toast('读取本地视频失败'); });
  }

  function deleteRemoteVideo(id, name) {
    if (!window.confirm('确定从家庭服务器删除「' + (name || '这个视频') + '」吗？本机副本不会被删除。')) return;
    fetch(serverApi('/api/video/' + encodeURIComponent(id)), { method: 'DELETE' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function () { toast('已从家庭服务器删除'); refreshVideoUI(); })
      .catch(function () { toast('删除失败，请检查服务器连接'); });
  }

  function playRemoteVideo(item) {
    if (currentVideoUrl) { URL.revokeObjectURL(currentVideoUrl); currentVideoUrl = null; }
    var src = serverApi('/api/video/' + encodeURIComponent(item.id));
    el.localVideoPlayer.src = src;
    el.videoPlayerTitle.textContent = item.name;
    var rider = item.riderId ? RIDERS.find(function (x) { return x.id === item.riderId; }) : null;
    el.videoPlayerMeta.innerHTML = '☁️ 家庭服务器播放 · ' + fmtSize(item.size) +
      ' · 支持拖动进度条' + (rider ? ' · 对应作品：' + esc(rider.name) : '');
    el.videoPlayerOverlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    var p = el.localVideoPlayer.play();
    if (p && p.catch) p.catch(function () {});
  }

  function saveVideoFile(file, id) {
    if (!file) return Promise.reject(new Error('未选择文件'));
    if (!/^video\//.test(file.type) && !/\.(mp4|mkv|webm|mov|m4v|avi)$/i.test(file.name)) {
      toast('请选择视频文件（mp4 / mkv / webm 等）');
      return Promise.reject(new Error('不是视频文件'));
    }
    var rid = id || ('file_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
    toast('正在保存到本机视频库…');
    return idbPut({ id: rid, name: file.name, size: file.size, type: file.type, blob: file, at: Date.now() })
      .then(function () {
        toast('已保存到本机，可直接播放');
        refreshVideoUI();
        playVideo(rid);
      })
      .catch(function (err) {
        var msg = err && err.name === 'QuotaExceededError'
          ? '本机空间不足，请先删除部分视频'
          : (err && err.message) || '保存失败';
        toast('保存失败：' + msg);
        throw err;
      });
  }

  function playVideo(id) {
    idbGet(id).then(function (rec) {
      if (!rec) { toast('视频不存在，可能已被删除'); return; }
      if (currentVideoUrl) URL.revokeObjectURL(currentVideoUrl);
      currentVideoUrl = URL.createObjectURL(rec.blob);
      el.localVideoPlayer.src = currentVideoUrl;
      el.videoPlayerTitle.textContent = rec.name;
      var rider = RIDERS.find(function (x) { return x.id === id; });
      el.videoPlayerMeta.innerHTML = '画质取决于源文件 · ' + fmtSize(rec.size) +
        ' · 本机播放无需联网' + (rider ? ' · 对应作品：' + esc(rider.name) : '');
      el.videoPlayerOverlay.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      var p = el.localVideoPlayer.play();
      if (p && p.catch) p.catch(function () {});
    }).catch(function () { toast('读取视频失败'); });
  }

  function closeVideoPlayer() {
    el.localVideoPlayer.pause();
    el.videoPlayerOverlay.classList.add('hidden');
    if (currentVideoUrl) { URL.revokeObjectURL(currentVideoUrl); currentVideoUrl = null; }
    el.localVideoPlayer.removeAttribute('src');
    el.localVideoPlayer.load();
    if (el.modalOverlay.classList.contains('hidden') && el.drawerOverlay.classList.contains('hidden') && el.videoLibOverlay.classList.contains('hidden')) {
      document.body.style.overflow = '';
    }
  }

  function videoItemHtml(rec, source, synced) {
    var rider = rec.riderId
      ? RIDERS.find(function (x) { return x.id === rec.riderId; })
      : RIDERS.find(function (x) { return x.id === rec.id; });
    var id = rec.id;
    var badge = source === 'remote'
      ? '<span class="video-src remote">☁️ 家庭服务器</span>'
      : '<span class="video-src local">📱 本机</span>';
    if (source === 'local' && synced) badge += '<span class="video-src synced">✓ 已同步</span>';
    var actions = '';
    if (source === 'local') {
      actions += '<button class="card-watch-btn" data-video-play="' + esc(id) + '">▶ 播放</button>';
      actions += '<button class="video-cloud-btn' + (synced ? ' done' : '') + '" data-video-upload="' + esc(id) + '">' + (synced ? '重新上传' : '☁️ 上传同步') + '</button>';
      actions += '<button class="video-del-btn" data-video-del="' + esc(id) + '">删除本机</button>';
    } else {
      actions += '<button class="card-watch-btn" data-remote-play="' + esc(id) + '">▶ 在线播放</button>';
      actions += '<button class="video-del-btn" data-remote-del="' + esc(id) + '" data-name="' + esc(rec.name) + '">删除云端</button>';
    }
    return '<div class="video-lib-item">' +
      '<div class="video-lib-thumb">' + (rider
        ? '<img src="' + esc(rider.cover || 'covers/h1.jpg') + '" alt="" loading="lazy" onerror="this.style.display=\'none\'" />'
        : '🎞️') + '</div>' +
      '<div class="video-lib-main">' +
        '<div class="video-lib-title">' + esc(rec.name) + '</div>' +
        '<div class="video-lib-sub">' + (rider ? esc(rider.name) + ' · ' : '') + fmtSize(rec.size) + ' · ' + (rec.at ? new Date(rec.at).toLocaleDateString() : '') + '</div>' +
        '<div class="video-lib-badges">' + badge + '</div>' +
        '<div class="video-lib-actions">' + actions + '</div>' +
      '</div>' +
    '</div>';
  }

  function renderVideoLib() {
    updateServerStatus();
    Promise.all([
      idbGetAll().catch(function () { return []; }),
      fetchRemoteVideos()
    ]).then(function (results) {
      var locals = results[0].slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
      var remotes = results[1].slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
      var remoteIds = remotes.map(function (x) { return x.id; });
      var hasServer = !!getServerUrl();

      el.videoLibCount.textContent = locals.length + remotes.length;
      var localTotal = locals.reduce(function (s, r) { return s + (r.size || 0); }, 0);
      var remoteTotal = remotes.reduce(function (s, r) { return s + (r.size || 0); }, 0);
      var parts = ['本机 <strong>' + locals.length + '</strong> 个 · ' + fmtSize(localTotal)];
      if (hasServer) parts.push('云端 <strong>' + remotes.length + '</strong> 个 · ' + fmtSize(remoteTotal));
      el.videoLibInfo.innerHTML = '<span>' + parts.join('</span><span>') + '</span>';

      if (!locals.length && !remotes.length) {
        el.videoLibList.innerHTML = '<div class="drawer-empty">视频库还是空的。<br />点上方按钮导入你自己的视频文件，再点「☁️ 上传同步」让换设备也能看。</div>';
        return;
      }

      var html = '';
      if (locals.length) {
        html += '<div class="video-group-label">📱 本机视频</div>';
        html += locals.map(function (rec) {
          return videoItemHtml(rec, 'local', remoteIds.indexOf(rec.id) >= 0);
        }).join('');
      }
      if (remotes.length) {
        html += '<div class="video-group-label">☁️ 家庭服务器</div>';
        html += remotes.map(function (rec) { return videoItemHtml(rec, 'remote', false); }).join('');
      } else if (hasServer && locals.length) {
        html += '<div class="video-group-hint">本机视频还没有同步到家庭服务器。点每条的「☁️ 上传同步」即可在其它设备观看。</div>';
      }
      el.videoLibList.innerHTML = html;
    }).catch(function () {
      el.videoLibList.innerHTML = '<div class="drawer-empty">视频库加载失败，请刷新页面重试。</div>';
    });
  }

  function updateServerStatus() {
    var base = getServerUrl();
    el.serverUrlInput.value = base;
    if (!base) {
      el.serverStatus.textContent = '未配置';
      el.serverStatus.className = 'server-status';
      return;
    }
    el.serverStatus.textContent = '连接中…';
    el.serverStatus.className = 'server-status checking';
    testServer().then(function () {
      el.serverStatus.textContent = '✓ 已连接';
      el.serverStatus.className = 'server-status ok';
    }).catch(function (err) {
      el.serverStatus.textContent = '✗ 连接失败';
      el.serverStatus.className = 'server-status fail';
      el.serverHint.textContent = '连不上：' + ((err && err.message) || '未知错误') + '。请确认家里电脑已启动视频服务器、装好 Tailscale，并填对地址（含端口）。';
    });
  }

  function bindVideoDrop(box, id) {
    ['dragenter', 'dragover'].forEach(function (evt) {
      box.addEventListener(evt, function (e) { e.preventDefault(); box.classList.add('dragover'); });
    });
    ['dragleave', 'drop'].forEach(function (evt) {
      box.addEventListener(evt, function (e) { e.preventDefault(); box.classList.remove('dragover'); });
    });
    box.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) saveVideoFile(f, id);
    });
    var input = box.querySelector('#modalVideoInput');
    if (input) {
      input.addEventListener('change', function (e) {
        var f = e.target.files && e.target.files[0];
        if (f) saveVideoFile(f, id);
      });
    }
  }

  function renderModalVideo(r) {
    var box = document.getElementById('modalLocalVideo');
    if (!box) return;
    Promise.all([
      idbGet(r.id).catch(function () { return null; }),
      fetchRemoteVideos()
    ]).then(function (results) {
      var local = results[0];
      var remote = results[1].filter(function (x) { return x.id === r.id; })[0] || null;
      var html = '';

      if (remote) {
        html += '<div class="local-video-ready cloud">' +
          '<div class="lvr-info"><strong>☁️ 家庭服务器已有视频</strong><span>' + esc(remote.name) + ' · ' + fmtSize(remote.size) + ' · 换设备也能看</span></div>' +
          '<div class="lvr-actions">' +
            '<button class="card-watch-btn" data-remote-play="' + esc(r.id) + '">▶ 在线播放</button>' +
            '<button class="video-del-btn" data-remote-del="' + esc(r.id) + '" data-name="' + esc(remote.name) + '">删除云端</button>' +
          '</div>' +
        '</div>';
      }

      if (local) {
        html += '<div class="local-video-ready">' +
          '<div class="lvr-info"><strong>📱 本机视频</strong><span>' + esc(local.name) + ' · ' + fmtSize(local.size) + (remote ? ' · 已同步' : '') + '</span></div>' +
          '<div class="lvr-actions">' +
            '<button class="card-watch-btn" data-video-play="' + esc(r.id) + '">▶ 本机播放</button>' +
            (remote ? '' : '<button class="video-cloud-btn" data-video-upload="' + esc(r.id) + '">☁️ 上传同步</button>') +
            '<label class="card-detail-btn" for="modalVideoInput">更换</label>' +
            '<button class="video-del-btn" data-video-del="' + esc(r.id) + '">删除本机</button>' +
          '</div>' +
          '<input type="file" id="modalVideoInput" accept="video/*" hidden />' +
        '</div>';
      } else {
        html += '<label class="local-video-drop" for="modalVideoInput">' +
          '<span>📂</span><strong>导入本地高清视频</strong>' +
          '<small>点击选择视频文件，或把文件直接拖到这里</small></label>' +
          '<input type="file" id="modalVideoInput" accept="video/*" hidden />' +
          '<p class="local-video-tip">文件只保存在这台设备的浏览器里；配置家庭服务器后可一键同步，换设备也能看。请只导入你依法拥有的视频。</p>';
      }
      box.innerHTML = html;
      bindVideoDrop(box, r.id);
    }).catch(function () {
      box.innerHTML = '<p class="local-video-tip">当前浏览器无法使用本地存储。</p>';
    });
  }

  function refreshVideoUI() {
    renderVideoLib();
    if (!el.modalOverlay.classList.contains('hidden')) {
      var title = document.getElementById('modalTitle');
      if (title) {
        var r = RIDERS.find(function (x) { return x.name === title.textContent; });
        if (r) renderModalVideo(r);
      }
    }
  }

  function openVideoLib() {
    renderVideoLib();
    el.videoLibOverlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeVideoLib() {
    el.videoLibOverlay.classList.add('hidden');
    if (el.modalOverlay.classList.contains('hidden') && el.drawerOverlay.classList.contains('hidden') && el.videoPlayerOverlay.classList.contains('hidden')) {
      document.body.style.overflow = '';
    }
  }

  // 封面图 HTML：真实图 + 加载失败兜底
  function coverHtml(r, cls) {
    var cover = r.cover || 'covers/h1.jpg';
    return '<div class="' + cls + '" style="--card-color:' + esc(r.color) + '">' +
      '<img src="' + esc(cover) + '" alt="' + esc(r.name) + '封面" loading="lazy" ' +
      'onerror="this.style.display=\'none\'" />' +
      '<span class="cover-shade"></span>' +
      '<span class="cover-title">' + esc(r.name) + '</span>' +
      '</div>';
  }

  // ---------- 作品库渲染 ----------
  function renderSeries() {
    var list = RIDERS.filter(function (r) {
      if (state.era === 'watching') {
        if (!watchlist[r.id]) return false;
      } else if (state.era !== 'all' && r.era !== state.era) {
        return false;
      }
      if (state.query) {
        var q = state.query.toLowerCase();
        var hay = [r.name, r.en, r.rider, r.hero, r.intro, r.highlight].concat(r.tags).join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    list.sort(function (a, b) {
      if (state.sort === 'rating-desc') return (b.rating || 0) - (a.rating || 0) || a.year - b.year;
      if (state.sort === 'year-desc') return b.year - a.year;
      if (state.era === 'watching') {
        return (watchlist[b.id].at || 0) - (watchlist[a.id].at || 0);
      }
      return a.year - b.year;
    });

    // 年代说明
    if (state.era === 'watching') {
      el.eraIntro.innerHTML = '<strong>我的追番</strong>你已加入 ' + watchCount() + ' 部作品。在卡片或详情页可以切换追番状态。';
    } else if (state.era === 'all') {
      el.eraIntro.innerHTML = '<strong>全部作品</strong>收录昭和、平成、令和三个时代共 ' + RIDERS.length + ' 部 TV 正作。';
    } else {
      var e = ERAS[state.era];
      var count = RIDERS.filter(function (r) { return r.era === state.era; }).length;
      el.eraIntro.innerHTML = '<strong>' + esc(e.name) + ' · ' + esc(e.range) + '</strong>' + esc(e.desc) + ' 共 ' + count + ' 部。';
    }

    el.emptyState.classList.toggle('hidden', list.length > 0);
    if (!list.length) {
      el.emptyState.textContent = state.era === 'watching'
        ? '追番清单还是空的，去作品库点「+ 追番」添加吧。'
        : '没有找到匹配的作品，换个关键词试试。';
    }

    el.seriesGrid.innerHTML = list.map(function (r) {
      var hotTags = r.tags.filter(function (t) { return t === '神作' || t === '入坑首选' || t === '高分' || t === '最新作'; });
      var tags = r.tags.slice(0, 3).map(function (t) {
        return '<span class="tag' + (hotTags.indexOf(t) >= 0 ? ' hot' : '') + '">' + esc(t) + '</span>';
      }).join('');
      var inList = !!watchlist[r.id];
      var st = inList ? watchlist[r.id].status : '';
      return '' +
        '<article class="rider-card" data-id="' + esc(r.id) + '" style="--card-color:' + esc(r.color) + '">' +
          '<div class="card-cover-wrap">' +
            coverHtml(r, 'card-cover') +
            '<span class="card-era">' + esc(eraName(r.era)) + '</span>' +
            '<span class="card-year">' + r.year + '</span>' +
            '<button class="watch-toggle' + (inList ? ' added' : '') + '" data-watch="' + esc(r.id) + '" ' +
              'title="' + (inList ? '已在追番清单 · ' + statusLabel(st) : '加入追番清单') + '">' +
              (inList ? '✓ ' + statusLabel(st) : '+ 追番') +
            '</button>' +
          '</div>' +
          '<div class="card-body">' +
            '<h3 class="card-title">' + esc(r.name) + '</h3>' +
            '<div class="card-en">' + esc(r.en) + '</div>' +
            '<div class="card-rating">' +
              (r.rating
                ? '<span class="rating-num">' + r.rating.toFixed(1) + '</span><span class="rating-stars">' + stars(r.rating) + '</span>'
                : '<span class="rating-num" style="font-size:15px;color:var(--muted)">待播出</span>') +
            '</div>' +
            '<p class="card-intro">' + esc(r.intro) + '</p>' +
            '<div class="card-tags">' + tags + '</div>' +
            '<div class="card-actions">' +
              '<button class="card-watch-btn" data-open="' + esc(r.id) + '">▶ 观看</button>' +
              '<button class="card-detail-btn" data-open="' + esc(r.id) + '">详情 →</button>' +
            '</div>' +
          '</div>' +
        '</article>';
    }).join('');
  }

  // ---------- 精选推荐 ----------
  function renderPicks() {
    el.picksGrid.innerHTML = PICKS.map(function (p) {
      var items = p.ids.map(function (id, i) {
        var r = RIDERS.find(function (x) { return x.id === id; });
        if (!r) return '';
        return '<div class="pick-item" data-id="' + esc(r.id) + '">' +
          '<span class="pick-rank">' + (i + 1) + '</span>' +
          '<span class="pick-name">' + esc(r.name) + '</span>' +
          '<span class="pick-year">' + r.year + '</span>' +
          '<span class="pick-score">' + (r.rating ? r.rating.toFixed(1) : '—') + '</span>' +
        '</div>';
      }).join('');
      return '<div class="pick-card" style="--pick-color:' + esc(p.color) + '">' +
        '<div class="pick-head">' +
          '<div class="pick-icon">' + p.icon + '</div>' +
          '<div><h3>' + esc(p.title) + '</h3><p>' + esc(p.sub) + '</p></div>' +
        '</div>' +
        '<div class="pick-items">' + items + '</div>' +
      '</div>';
    }).join('');
  }

  // ---------- 排行榜 ----------
  function renderRanking() {
    var top = RIDERS.filter(function (r) { return r.rating > 0; })
      .sort(function (a, b) { return b.rating - a.rating; })
      .slice(0, 10);
    el.rankingList.innerHTML = top.map(function (r, i) {
      return '<div class="rank-row" data-id="' + esc(r.id) + '">' +
        '<span class="rank-num">' + (i + 1) + '</span>' +
        '<div class="rank-cover"><img src="' + esc(r.cover || 'covers/h1.jpg') + '" alt="" loading="lazy" onerror="this.style.display=\'none\'" /></div>' +
        '<div class="rank-main">' +
          '<div class="rank-title">' + esc(r.name) + ' <span style="color:var(--muted);font-size:12px;font-weight:400">' + r.year + ' · ' + esc(eraName(r.era)) + '</span></div>' +
          '<div class="rank-desc">' + esc(r.highlight) + '</div>' +
        '</div>' +
        '<span class="rank-score">' + r.rating.toFixed(1) + '</span>' +
      '</div>';
    }).join('');
  }

  // ---------- 万代产品 ----------
  function renderProducts() {
    var list = PRODUCTS.filter(function (p) {
      return state.productCat === 'all' || p.category === state.productCat;
    });
    el.productsGrid.innerHTML = list.map(function (p) {
      return '<article class="product-card" style="--product-color:' + esc(p.color) + '">' +
        '<div class="product-top">' +
          '<div class="product-icon">' + p.icon + '</div>' +
          '<div class="product-price">' + esc(p.price) + '</div>' +
        '</div>' +
        '<h3>' + esc(p.name) + '</h3>' +
        '<div class="product-en">' + esc(p.en) + '</div>' +
        '<p class="product-desc">' + esc(p.desc) + '</p>' +
        '<div class="product-examples"><strong>代表产品</strong>' + esc(p.examples) + '</div>' +
      '</article>';
    }).join('');
  }

  // ---------- 观看链接 ----------
  function watchLinksHtml(r) {
    if (!r.watch || !r.watch.length) return '<span class="no-watch">暂无观看链接</span>';
    return r.watch.map(function (w) {
      return '<a class="watch-link" href="' + esc(w.u) + '" target="_blank" rel="noopener noreferrer">' +
        '▶ ' + esc(w.n) + '</a>';
    }).join('');
  }

  // ---------- 详情弹窗 ----------
  function openModal(id) {
    var r = RIDERS.find(function (x) { return x.id === id; });
    if (!r) return;
    var inList = !!watchlist[r.id];
    var st = inList ? watchlist[r.id].status : '';
    el.modalBody.innerHTML = '' +
      '<div class="modal-cover" style="--modal-color:' + esc(r.color) + '">' +
        '<img src="' + esc(r.cover || 'covers/h1.jpg') + '" alt="' + esc(r.name) + '封面" onerror="this.style.display=\'none\'" />' +
        '<div class="modal-cover-shade"></div>' +
        '<div class="modal-cover-info">' +
          '<div class="m-era">' + esc(eraName(r.era)) + ' · ' + r.year + ' · ' + esc(r.rider) + '</div>' +
          '<h2 id="modalTitle">' + esc(r.name) + '</h2>' +
        '</div>' +
      '</div>' +
      '<div class="modal-content">' +
        '<div class="modal-meta">' +
          '<div class="meta-item"><span>首播年份</span><strong>' + r.year + ' 年</strong></div>' +
          '<div class="meta-item"><span>社区评分</span><strong style="color:var(--gold)">' + (r.rating ? r.rating.toFixed(1) + ' / 10' : '待播出') + '</strong></div>' +
          '<div class="meta-item"><span>主角骑士</span><strong>' + esc(r.rider) + '</strong></div>' +
          '<div class="meta-item"><span>主演 / 角色</span><strong>' + esc(r.hero) + '</strong></div>' +
        '</div>' +
        '<div class="modal-section-label">作品简介</div>' +
        '<p class="modal-text">' + esc(r.intro) + '</p>' +
        '<div class="modal-section-label">为什么值得看</div>' +
        '<div class="modal-highlight">' + esc(r.highlight) + '</div>' +
        '<div class="modal-tags">' + r.tags.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>' +
        '<div class="modal-section-label">在线观看（正版平台）</div>' +
        '<div class="modal-watch-links">' + watchLinksHtml(r) + '</div>' +
        '<p class="watch-note">链接指向各平台站内搜索结果，具体片源以平台实际收录为准。</p>' +
        '<div class="modal-section-label">本地高清播放</div>' +
        '<div class="local-video-section" id="modalLocalVideo"></div>' +
        '<div class="modal-watchlist">' +
          '<div class="modal-watchlist-label">追番状态</div>' +
          '<div class="status-btns">' +
            ['want','doing','done'].map(function (s) {
              return '<button class="status-btn' + (inList && st === s ? ' active' : '') + '" data-status-set="' + s + '" data-rider="' + esc(r.id) + '">' + statusLabel(s) + '</button>';
            }).join('') +
          '</div>' +
          (inList ? '<button class="status-remove" data-status-remove="' + esc(r.id) + '">从清单移除</button>' : '') +
        '</div>' +
      '</div>';
    el.modalOverlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    renderModalVideo(r);
  }

  function closeModal() {
    el.modalOverlay.classList.add('hidden');
    document.body.style.overflow = '';
  }

  // ---------- 追番清单抽屉 ----------
  function openDrawer() {
    renderDrawer();
    el.drawerOverlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    el.drawerOverlay.classList.add('hidden');
    document.body.style.overflow = '';
  }

  function renderDrawer() {
    var entries = Object.keys(watchlist).map(function (id) {
      return { r: RIDERS.find(function (x) { return x.id === id; }), info: watchlist[id] };
    }).filter(function (e) { return e.r; });

    if (state.drawerStatus !== 'all') {
      entries = entries.filter(function (e) { return e.info.status === state.drawerStatus; });
    }
    entries.sort(function (a, b) { return (b.info.at || 0) - (a.info.at || 0); });

    // 统计
    var all = Object.keys(watchlist).map(function (id) { return watchlist[id].status; });
    var want = all.filter(function (s) { return s === 'want'; }).length;
    var doing = all.filter(function (s) { return s === 'doing'; }).length;
    var done = all.filter(function (s) { return s === 'done'; }).length;
    el.drawerStats.innerHTML = '<span>共 <strong>' + all.length + '</strong> 部</span>' +
      '<span>想看 <strong>' + want + '</strong></span>' +
      '<span>在看 <strong>' + doing + '</strong></span>' +
      '<span>看完 <strong>' + done + '</strong></span>';

    if (!entries.length) {
      el.drawerList.innerHTML = '<div class="drawer-empty">' +
        (watchCount() === 0 ? '清单还是空的。在作品卡片上点「+ 追番」，或在详情页选择追番状态。' : '此分类下暂无作品。') +
        '</div>';
      return;
    }

    el.drawerList.innerHTML = entries.map(function (e) {
      var r = e.r, info = e.info;
      return '<div class="drawer-item" data-id="' + esc(r.id) + '">' +
        '<div class="drawer-item-cover"><img src="' + esc(r.cover || 'covers/h1.jpg') + '" alt="" loading="lazy" onerror="this.style.display=\'none\'" /></div>' +
        '<div class="drawer-item-main">' +
          '<div class="drawer-item-title">' + esc(r.name) + '</div>' +
          '<div class="drawer-item-sub">' + r.year + ' · ' + esc(eraName(r.era)) + (r.rating ? ' · ★' + r.rating.toFixed(1) : '') + '</div>' +
          '<div class="drawer-item-actions">' +
            ['want','doing','done'].map(function (s) {
              return '<button class="mini-status' + (info.status === s ? ' active' : '') + '" data-dset="' + s + '" data-rider="' + esc(r.id) + '">' + statusLabel(s) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<button class="drawer-item-del" data-dremove="' + esc(r.id) + '" title="移除">✕</button>' +
      '</div>';
    }).join('');
  }

  function setStatus(id, status) {
    watchlist[id] = { status: status, at: Date.now() };
    saveWatchlist();
    refreshWatchUI();
  }

  function removeFromList(id) {
    delete watchlist[id];
    saveWatchlist();
    refreshWatchUI();
  }

  function refreshWatchUI() {
    var n = watchCount();
    el.watchlistCount.textContent = n;
    el.watchingTabCount.textContent = n;
    renderSeries();
    renderDrawer();
    // 若弹窗打开，同步追番按钮状态
    if (!el.modalOverlay.classList.contains('hidden')) {
      var title = document.getElementById('modalTitle');
      if (title) {
        var r = RIDERS.find(function (x) { return x.name === title.textContent; });
        if (r) openModal(r.id);
      }
    }
  }

  function exportList() {
    var lines = RIDERS.filter(function (r) { return watchlist[r.id]; }).map(function (r) {
      var info = watchlist[r.id];
      return '[' + statusLabel(info.status) + '] ' + r.name + ' (' + r.year + ')';
    });
    var text = '我的假面骑士追番清单\n' + lines.join('\n');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast('清单已复制到剪贴板'); });
      } else {
        var ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); document.body.removeChild(ta);
        toast('清单已复制');
      }
    } catch (e) { toast('复制失败，请手动选择'); }
  }

  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast'; t.className = 'toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.classList.remove('show'); }, 2000);
  }

  // ---------- 事件绑定 ----------
  el.eraTabs.addEventListener('click', function (e) {
    var btn = e.target.closest('.era-tab');
    if (!btn) return;
    state.era = btn.dataset.era;
    Array.prototype.forEach.call(el.eraTabs.children, function (b) { b.classList.toggle('active', b === btn); });
    renderSeries();
  });

  el.searchInput.addEventListener('input', function (e) {
    state.query = e.target.value.trim();
    renderSeries();
  });

  el.sortSelect.addEventListener('change', function (e) {
    state.sort = e.target.value;
    renderSeries();
  });

  el.productFilters.addEventListener('click', function (e) {
    var btn = e.target.closest('.product-filter');
    if (!btn) return;
    state.productCat = btn.dataset.cat;
    Array.prototype.forEach.call(el.productFilters.children, function (b) { b.classList.toggle('active', b === btn); });
    renderProducts();
  });

  // 卡片区域：追番按钮 / 观看 / 详情
  document.addEventListener('click', function (e) {
    var vPlay = e.target.closest('[data-video-play]');
    if (vPlay) {
      e.stopPropagation();
      playVideo(vPlay.dataset.videoPlay);
      return;
    }
    var rPlay = e.target.closest('[data-remote-play]');
    if (rPlay) {
      e.stopPropagation();
      var rpid = rPlay.dataset.remotePlay;
      fetchRemoteVideos().then(function (list) {
        var item = list.filter(function (x) { return x.id === rpid; })[0];
        if (item) playRemoteVideo(item);
        else toast('云端视频未找到，请检查服务器连接');
      });
      return;
    }
    var vUpload = e.target.closest('[data-video-upload]');
    if (vUpload) {
      e.stopPropagation();
      uploadLocalToServer(vUpload.dataset.videoUpload);
      return;
    }
    var rDel = e.target.closest('[data-remote-del]');
    if (rDel) {
      e.stopPropagation();
      deleteRemoteVideo(rDel.dataset.remoteDel, rDel.dataset.name);
      return;
    }
    var vDel = e.target.closest('[data-video-del]');
    if (vDel) {
      e.stopPropagation();
      var delId = vDel.dataset.videoDel;
      if (window.confirm('确定删除这个本地视频吗？此操作不可撤销。')) {
        idbDelete(delId).then(function () {
          toast('已删除本地视频');
          refreshVideoUI();
        }).catch(function () { toast('删除失败'); });
      }
      return;
    }
    var watchBtn = e.target.closest('[data-watch]');
    if (watchBtn) {
      e.stopPropagation();
      var wid = watchBtn.dataset.watch;
      if (watchlist[wid]) {
        removeFromList(wid);
        toast('已从追番清单移除');
      } else {
        setStatus(wid, 'want');
        toast('已加入追番清单（想看）');
      }
      return;
    }
    var openBtn = e.target.closest('[data-open]');
    if (openBtn) {
      openModal(openBtn.dataset.open);
      return;
    }
    // 追番状态按钮（弹窗内）
    var statusBtn = e.target.closest('[data-status-set]');
    if (statusBtn) {
      setStatus(statusBtn.dataset.rider, statusBtn.dataset.statusSet);
      toast('已设为「' + statusLabel(statusBtn.dataset.statusSet) + '」');
      return;
    }
    var removeBtn = e.target.closest('[data-status-remove]');
    if (removeBtn) {
      removeFromList(removeBtn.dataset.statusRemove);
      toast('已从清单移除');
      return;
    }
    // 抽屉内状态/删除
    var dset = e.target.closest('[data-dset]');
    if (dset) {
      setStatus(dset.dataset.rider, dset.dataset.dset);
      return;
    }
    var dremove = e.target.closest('[data-dremove]');
    if (dremove) {
      e.stopPropagation();
      removeFromList(dremove.dataset.dremove);
      return;
    }
    // 卡片 / 精选 / 排行榜点击打开详情
    var target = e.target.closest('[data-id]');
    if (target && target.closest('#seriesGrid, #picksGrid, #rankingList, #drawerList')) {
      openModal(target.dataset.id);
    }
  });

  el.modalClose.addEventListener('click', closeModal);
  el.modalOverlay.addEventListener('click', function (e) { if (e.target === el.modalOverlay) closeModal(); });

  el.watchlistBtn.addEventListener('click', openDrawer);
  el.videoLibBtn.addEventListener('click', openVideoLib);
  el.videoLibClose.addEventListener('click', closeVideoLib);
  el.videoLibOverlay.addEventListener('click', function (e) { if (e.target === el.videoLibOverlay) closeVideoLib(); });
  el.globalVideoInput.addEventListener('change', function (e) {
    var files = Array.prototype.slice.call(e.target.files || []);
    e.target.value = '';
    files.forEach(function (f) { saveVideoFile(f); });
  });
  el.videoPlayerClose.addEventListener('click', closeVideoPlayer);
  el.videoPlayerOverlay.addEventListener('click', function (e) { if (e.target === el.videoPlayerOverlay) closeVideoPlayer(); });
  el.localVideoPlayer.addEventListener('error', function () { toast('视频格式可能无法在当前浏览器播放'); });
  el.serverSaveBtn.addEventListener('click', function () {
    var v = el.serverUrlInput.value.trim().replace(/\/+$/, '');
    if (!v) { setServerUrl(''); el.serverStatus.textContent = '未配置'; el.serverStatus.className = 'server-status'; renderVideoLib(); return; }
    if (!/^https?:\/\//.test(v)) { toast('地址需以 http:// 或 https:// 开头'); return; }
    setServerUrl(v);
    el.serverStatus.textContent = '连接中…';
    el.serverStatus.className = 'server-status checking';
    testServer().then(function () {
      el.serverStatus.textContent = '✓ 已连接';
      el.serverStatus.className = 'server-status ok';
      toast('家庭服务器已连接');
      renderVideoLib();
    }).catch(function (err) {
      el.serverStatus.textContent = '✗ 已保存，但连不上';
      el.serverStatus.className = 'server-status fail';
      el.serverHint.textContent = '地址已保存，但连不上：' + ((err && err.message) || '未知错误') + '。检查家里电脑是否开机并启动了视频服务器。';
    });
  });
  el.serverUrlInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') el.serverSaveBtn.click();
  });
  el.drawerClose.addEventListener('click', closeDrawer);
  el.drawerOverlay.addEventListener('click', function (e) { if (e.target === el.drawerOverlay) closeDrawer(); });
  el.drawerFilters.addEventListener('click', function (e) {
    var btn = e.target.closest('.drawer-filter');
    if (!btn) return;
    state.drawerStatus = btn.dataset.status;
    Array.prototype.forEach.call(el.drawerFilters.children, function (b) { b.classList.toggle('active', b === btn); });
    renderDrawer();
  });
  el.drawerExport.addEventListener('click', exportList);
  el.drawerClear.addEventListener('click', function () {
    if (!watchCount()) { toast('清单已为空'); return; }
    if (window.confirm('确定清空整个追番清单吗？此操作不可撤销。')) {
      watchlist = {};
      saveWatchlist();
      refreshWatchUI();
      toast('清单已清空');
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!el.videoPlayerOverlay.classList.contains('hidden')) closeVideoPlayer();
    closeModal();
    closeDrawer();
    closeVideoLib();
  });

  el.menuToggle.addEventListener('click', function () { el.navLinks.classList.toggle('open'); });
  el.navLinks.addEventListener('click', function (e) {
    if (e.target.tagName === 'A') el.navLinks.classList.remove('open');
  });

  // ---------- 初始化 ----------
  el.statTotal.textContent = RIDERS.length;
  el.watchlistCount.textContent = watchCount();
  el.watchingTabCount.textContent = watchCount();
  renderSeries();
  renderPicks();
  renderRanking();
  renderProducts();
  refreshVideoUI();
})();
