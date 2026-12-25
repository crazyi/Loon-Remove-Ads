// 航旅纵横首页广告清理 v5（umehome.umetrip.com，protobuf 二进制）
// 证据：抓包 292 / id=43091；本地复放响应 resp.bin（同结构，78371 字节）
// 结构：f7/f1/f2 为首页卡片列表容器，repeated field 5 每项是一张卡片；
//       其中 3 张含广告标记（两张 adBannerImg 顶部横幅、一个 serviceTagR=回归好礼 浮层）。
// 方案：把含广告标记的 f5 卡片 tag 0x2A（field 5 wire 2）改为等长未知字段 tag 0x7A（field 15 wire 2）。
//       App 解析时忽略未知字段，卡片从列表消失；字节长度、所有长度前缀与其它卡片均不变。

var raw = $response.body;
var u8;
if (typeof raw === "string") {
  u8 = new TextEncoder().encode(raw);
} else if (raw && typeof raw.length === "number") {
  u8 = new Uint8Array(raw);
} else {
  $done({});
}

var AD_ASCII = ["adBannerImg", "adTopImg", "midBannerImg", "ADVERT", "advert_"];
var GIFT = [0xe5, 0x9b, 0x9e, 0xe5, 0xbd, 0x92, 0xe5, 0xa5, 0xbd, 0xe7, 0xa4, 0xbc]; // 回归好礼

function hasAd(a, s, e) {
  var str = "";
  for (var i = s; i < e; i++) str += String.fromCharCode(a[i]);
  for (var k = 0; k < AD_ASCII.length; k++) {
    if (str.indexOf(AD_ASCII[k]) !== -1) return true;
  }
  for (var i2 = s; i2 + GIFT.length <= e; i2++) {
    var ok = true;
    for (var j = 0; j < GIFT.length; j++) {
      if (a[i2 + j] !== GIFT[j]) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}

function readVarint(a, p) {
  var v = 0, sh = 0;
  while (p < a.length) {
    var c = a[p++];
    v += (c & 127) * Math.pow(2, sh);
    if (!(c & 128)) return [v, p];
    sh += 7;
    if (sh > 35) return null;
  }
  return null;
}

// 解析一层；返回 [] 表示成功但无字段，null 表示不是合法 protobuf
function parseFields(a, start, end, depth) {
  var out = [], p = start;
  while (p < end) {
    var tp = p;
    var t = readVarint(a, p);
    if (!t) return null;
    var tag = t[0], p2 = t[1];
    if (p2 > end) return null;
    var f = Math.floor(tag / 8), w = tag % 8;
    if (f <= 0) return null;
    p = p2;
    if (w === 0) {
      var v = readVarint(a, p);
      if (!v || v[1] > end) return null;
      p = v[1];
      out.push({ f: f, w: w, tp: tp, vs: p, ve: p, ch: null });
    } else if (w === 1) {
      if (p + 8 > end) return null;
      p += 8;
      out.push({ f: f, w: w, tp: tp, vs: p, ve: p, ch: null });
    } else if (w === 5) {
      if (p + 4 > end) return null;
      p += 4;
      out.push({ f: f, w: w, tp: tp, vs: p, ve: p, ch: null });
    } else if (w === 2) {
      var ln = readVarint(a, p);
      if (!ln) return null;
      var vs = ln[1], ve = vs + ln[0];
      if (ve > end) return null;
      var ch = null;
      if (depth < 8 && ln[0] >= 2) ch = parseFields(a, vs, ve, depth + 1);
      out.push({ f: f, w: w, tp: tp, vs: vs, ve: ve, ch: ch });
      p = ve;
    } else {
      return null;
    }
  }
  return p === end ? out : null;
}

var logs = [];
function walk(a, nodes, depth) {
  if (!nodes || logs.length >= 20) return;
  var fieldsUsed = {};
  for (var i = 0; i < nodes.length; i++) fieldsUsed[nodes[i].f] = true;
  for (var j = 0; j < nodes.length; j++) {
    var n = nodes[j];
    if (n.f === 5 && n.w === 2 && !fieldsUsed[15] && hasAd(a, n.vs, n.ve)) {
      // 确认 tag 为单字节 0x2A（field 5 wire 2）
      if (a[n.tp] === 0x2a) {
        a[n.tp] = 0x7a; // field 15 wire 2，等长未知字段
        logs.push({ tagpos: n.tp, len: n.ve - n.vs });
      }
    }
    if (n.ch) walk(a, n.ch, depth + 1);
  }
}

var root = parseFields(u8, 0, u8.length, 0);
if (root) walk(u8, root, 0);
$done({ status: 200, body: u8 });
