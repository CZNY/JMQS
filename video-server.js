/* 假面骑士图鉴 · 家庭视频服务器（零依赖，仅用 Node 内置模块）
 * 作用：把你自己的视频文件存到家里这台电脑，手机通过 Tailscale 私有网络访问播放。
 * 启动：node video-server.js   （默认端口 8080，可用 PORT 环境变量改）
 * 数据：视频文件与索引都在同目录的 videos/ 下，不会上传到任何外部服务。
 */
'use strict';

var http = require('http');
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var PORT = process.env.PORT || 8080;
var DATA_DIR = path.join(__dirname, 'videos');
var INDEX_FILE = path.join(DATA_DIR, 'index.json');
var MAX_UPLOAD = 5 * 1024 * 1024 * 1024; // 单个文件上限 5GB

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function loadIndex() {
  try {
    var raw = fs.readFileSync(INDEX_FILE, 'utf8');
    var arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}
function saveIndex(arr) {
  fs.writeFileSync(INDEX_FILE, JSON.stringify(arr, null, 2));
}
function findItem(id) {
  return loadIndex().filter(function (x) { return x.id === id; })[0] || null;
}
function safeName(s) {
  return String(s || '').replace(/[\/\\:*?"<>|]/g, '_').slice(0, 120);
}

var CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-File-Name, X-File-Type, X-Rider-Id, X-Upload-Token',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges'
};

function json(res, code, obj) {
  var body = JSON.stringify(obj);
  res.writeHead(code, Object.assign({}, CORS, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  }));
  res.end(body);
}

var server = http.createServer(function (req, res) {
  var u = new URL(req.url, 'http://localhost');
  var pathname = u.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    return res.end();
  }

  // 健康检查
  if (pathname === '/api/health' && req.method === 'GET') {
    return json(res, 200, { ok: true, service: 'kr-family-video-server', version: 1, dir: DATA_DIR });
  }

  // 视频列表
  if (pathname === '/api/videos' && req.method === 'GET') {
    return json(res, 200, loadIndex());
  }

  // 上传：POST /api/upload?id=xxx   Header: X-File-Name / X-File-Type / X-Rider-Id
  if (pathname === '/api/upload' && req.method === 'POST') {
    var id = (u.searchParams.get('id') || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!id) return json(res, 400, { error: '缺少 id 参数' });
    var name = safeName(req.headers['x-file-name'] || 'video.mp4');
    var type = req.headers['x-file-type'] || 'video/mp4';
    var riderId = (req.headers['x-rider-id'] || '').replace(/[^a-zA-Z0-9_-]/g, '');
    var filePath = path.join(DATA_DIR, id + '.video');

    var existed = findItem(id);
    var tmpPath = filePath + '.tmp';
    var ws = fs.createWriteStream(tmpPath);
    var size = 0;
    var aborted = false;

    req.on('data', function (chunk) {
      size += chunk.length;
      if (size > MAX_UPLOAD && !aborted) {
        aborted = true;
        req.destroy();
        try { fs.unlinkSync(tmpPath); } catch (e) {}
        if (!res.headersSent) json(res, 413, { error: '文件超过 5GB 上限' });
      }
    });
    req.on('aborted', function () {
      aborted = true;
      try { fs.unlinkSync(tmpPath); } catch (e) {}
    });
    req.on('end', function () {
      if (aborted) return;
      ws.end(function () {
        try {
          if (existed) fs.unlinkSync(filePath);
          fs.renameSync(tmpPath, filePath);
          var list = loadIndex().filter(function (x) { return x.id !== id; });
          list.unshift({ id: id, name: name, type: type, riderId: riderId, size: size, at: Date.now() });
          saveIndex(list);
          json(res, 200, { ok: true, id: id, name: name, size: size, riderId: riderId });
          console.log('[上传] ' + name + ' (' + (size / 1048576).toFixed(1) + ' MB)');
        } catch (e) {
          try { fs.unlinkSync(tmpPath); } catch (e2) {}
          json(res, 500, { error: '保存失败: ' + e.message });
        }
      });
    });
    req.pipe(ws);
    return;
  }

  // 流式播放：GET /api/video/:id  （支持 Range）
  var playMatch = pathname.match(/^\/api\/video\/([A-Za-z0-9_-]+)$/);
  if (playMatch && req.method === 'GET') {
    var pid = playMatch[1];
    var item = findItem(pid);
    if (!item) return json(res, 404, { error: '视频不存在' });
    var vfile = path.join(DATA_DIR, pid + '.video');
    if (!fs.existsSync(vfile)) return json(res, 404, { error: '视频文件丢失' });
    var stat = fs.statSync(vfile);
    var mime = item.type || 'video/mp4';
    var range = req.headers.range;
    if (range) {
      var parts = range.replace(/bytes=/, '').split('-');
      var start = parseInt(parts[0], 10);
      var end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      if (isNaN(start) || start < 0 || start >= stat.size) {
        res.writeHead(416, Object.assign({}, CORS, { 'Content-Range': 'bytes */' + stat.size }));
        return res.end();
      }
      if (end >= stat.size) end = stat.size - 1;
      res.writeHead(206, Object.assign({}, CORS, {
        'Content-Type': mime,
        'Content-Length': end - start + 1,
        'Content-Range': 'bytes ' + start + '-' + end + '/' + stat.size,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache'
      }));
      return fs.createReadStream(vfile, { start: start, end: end }).pipe(res);
    }
    res.writeHead(200, Object.assign({}, CORS, {
      'Content-Type': mime,
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache'
    }));
    return fs.createReadStream(vfile).pipe(res);
  }

  // 删除：DELETE /api/video/:id
  if (playMatch && req.method === 'DELETE') {
    var did = playMatch[1];
    var ditem = findItem(did);
    if (!ditem) return json(res, 404, { error: '视频不存在' });
    var dfile = path.join(DATA_DIR, did + '.video');
    try { if (fs.existsSync(dfile)) fs.unlinkSync(dfile); } catch (e) {}
    saveIndex(loadIndex().filter(function (x) { return x.id !== did; }));
    console.log('[删除] ' + ditem.name);
    return json(res, 200, { ok: true });
  }

  json(res, 404, { error: 'Not Found' });
});

server.listen(PORT, function () {
  console.log('========================================');
  console.log(' 假面骑士图鉴 · 家庭视频服务器已启动');
  console.log(' 本机地址: http://localhost:' + PORT);
  console.log(' 视频目录: ' + DATA_DIR);
  console.log(' 仅家庭网络 / Tailscale 内可访问');
  console.log('========================================');
});
