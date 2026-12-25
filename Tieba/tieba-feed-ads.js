// 百度贴吧 · 首页「推荐」信息流去广告（excellent/personalized + ad/getFeedAd）
// 归档文件名：百度贴吧-20261225-v2.js
// 运行时脚本名（Loon）：tieba-feed-ads.js
//
// 依据（2026-12-25 实测，贴吧 23.0.1.0）：
//   1) POST https://tiebac.baidu.com/c/f/excellent/personalized?cmd=309264&format=protobuf
//      响应结构：顶层 field 1（6B 元数据）+ 顶层 field 2（主体）
//      主体内 field 9（实测 18,732B）就是一条广告：
//        field 9 → field 1 → field 29 / field 30（广告 JSON，含 ad_source_type、精选热推、Soul 等）
//      处理：删除主体里带广告标记（ad_source_type / 精选热推）的 field 9。
//   2) POST https://tiebac.baidu.com/c/f/ad/getFeedAd?cmd=309754&format=protobuf
//      专用广告接口：主体内 5 个 field 3 + 2 个 field 4（非空）即广告创意（brand_name / 广告 / 立即下载）
//      处理：删除主体里的非空 field 3 / field 4，保留 12 00 / 1a 00 等空占位。
//
// 注意：真机 Loon http-response(body) 脚本中 $response.body 为 Uint8Array（不是字符串），
//       这里按字节级读写 protobuf，并以 Uint8Array 返回；任何异常一律原样放行（$done({})）。

(function () {
  try {
    var body = $response.body;
    if (!(body instanceof Uint8Array) || body.length < 16) { $done({}); return; }

    var url = ($request && $request.url) ? $request.url : "";
    var isAdApi = url.indexOf("getFeedAd") >= 0;

    function readVarint(buf, pos, end) {
      var value = 0, shift = 0;
      while (pos < end && shift < 35) {
        var c = buf[pos++];
        value += (c & 0x7f) * Math.pow(2, shift);
        if (c < 0x80) return [value, pos];
        shift += 7;
      }
      return null;
    }

    function varintBytes(n) {
      var out = [];
      while (n > 0x7f) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 0x80); }
      out.push(n);
      return new Uint8Array(out);
    }

    function utf8(s) {
      var u = unescape(encodeURIComponent(s));
      var a = [];
      for (var i = 0; i < u.length; i++) a.push(u.charCodeAt(i));
      return a;
    }

    function hasBytes(buf, s, e, bytes) {
      var n = bytes.length;
      if (e - s < n) return false;
      outer: for (var i = s; i <= e - n; i++) {
        for (var j = 0; j < n; j++) { if (buf[i + j] !== bytes[j]) continue outer; }
        return true;
      }
      return false;
    }

    var MARK_ADSRC = utf8("ad_source_type");
    var MARK_HOT = utf8("精选热推");

    function hasMarker(buf, s, e) {
      return hasBytes(buf, s, e, MARK_ADSRC) || hasBytes(buf, s, e, MARK_HOT);
    }

    function parseFields(buf, s, e) {
      var out = [], i = s;
      while (i < e) {
        var start = i;
        var t = readVarint(buf, i, e);
        if (!t) return null;
        var tag = t[0], j = t[1];
        var f = Math.floor(tag / 8), w = tag & 7;
        if (f === 0) return null;
        var tagEnd = j, vs = j, ve = j;
        if (w === 0) {
          var v = readVarint(buf, j, e);
          if (!v) return null;
          ve = v[1];
        } else if (w === 1) {
          ve = j + 8;
        } else if (w === 5) {
          ve = j + 4;
        } else if (w === 2) {
          var L = readVarint(buf, j, e);
          if (!L) return null;
          vs = L[1];
          ve = vs + L[0];
        } else {
          return null;
        }
        if (ve > e) return null;
        out.push({ f: f, w: w, start: start, tagEnd: tagEnd, vs: vs, ve: ve, end: ve });
        i = ve;
      }
      return out;
    }

    function concat(list) {
      var total = 0, i;
      for (i = 0; i < list.length; i++) total += list[i].length;
      var out = new Uint8Array(total), off = 0;
      for (i = 0; i < list.length; i++) {
        out.set(list[i], off);
        off += list[i].length;
      }
      return out;
    }

    var top = parseFields(body, 0, body.length);
    if (!top) { $done({}); return; }

    var parts = [], changed = false;
    for (var i = 0; i < top.length; i++) {
      var node = top[i];
      if (node.f !== 2 || node.w !== 2) {
        parts.push(body.subarray(node.start, node.end));
        continue;
      }
      var kids = parseFields(body, node.vs, node.ve);
      if (!kids) {
        parts.push(body.subarray(node.start, node.end));
        continue;
      }
      var kept = [], removed = false;
      for (var k = 0; k < kids.length; k++) {
        var kid = kids[k];
        var drop = false;
        if (isAdApi) {
          // 专用广告接口：删除非空的 field 3 / field 4 广告条目
          if ((kid.f === 3 || kid.f === 4) && kid.w === 2 && kid.ve > kid.vs) drop = true;
        } else {
          // 推荐流：删除带广告标记的 field 9 广告条目
          if (kid.f === 9 && kid.w === 2 && hasMarker(body, kid.vs, kid.ve)) drop = true;
        }
        if (drop) { removed = true; continue; }
        kept.push(body.subarray(kid.start, kid.end));
      }
      if (!removed) {
        parts.push(body.subarray(node.start, node.end));
        continue;
      }
      var inner = concat(kept);
      parts.push(body.subarray(node.start, node.tagEnd));
      parts.push(varintBytes(inner.length));
      parts.push(inner);
      changed = true;
    }

    if (!changed) { $done({}); return; }
    $done({ body: concat(parts) });
  } catch (err) {
    $done({});
  }
})();
