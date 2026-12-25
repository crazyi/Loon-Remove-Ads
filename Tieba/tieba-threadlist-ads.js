// 百度贴吧 · 吧内帖子列表（frs/threadlist）信息流去广告
// 运行时脚本名（Loon）：tieba-threadlist-ads.js
// 归档文件名：百度贴吧-20261225-v1.js
//
// 依据（2026-12-25 实测，贴吧 23.0.1.0）：
//   POST https://tiebac.baidu.com/c/f/frs/threadlist?cmd=301002&format=protobuf
//   响应 protobuf 结构（request id 36674 / 34578）：
//     顶层 field 1  = 6B 元数据
//     顶层 field 2  = 主体（LEN）
//        ├ field 1 重复 = 帖子条目（保留）
//        ├ field 2 重复 = 其它卡片（保留）
//        └ field 3      = 广告包：只由 N 条广告条目（field 1）组成
//                          （实测 field 3 总长 == 各条 field 1 之和，无其它字段）
//   每条广告条目内部 field 29 为广告 JSON，含 "ad_source_type" / "brand_name":"京东热卖" 等。
//
// 处理：删除主体 field 2 中的 field 3；仅当 field 3 内容含 "ad_source_type" 标记时才删（防误删）。
//
// 注意：真机 Loon http-response(body) 脚本里 $response.body 是 Uint8Array（不是字符串），
//       因此这里全程做字节级 protobuf 读写，并以 Uint8Array 返回。
//       任何解析异常一律原样放行（$done({})），不破坏响应。

(function () {
  var MARK = "ad_source_type";

  try {
    var body = $response.body;
    if (!(body instanceof Uint8Array) || body.length < 16) { $done({}); return; }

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

    function hasMarker(buf, s, e) {
      var n = MARK.length;
      if (e - s < n) return false;
      outer: for (var i = s; i <= e - n; i++) {
        for (var j = 0; j < n; j++) {
          if (buf[i + j] !== MARK.charCodeAt(j)) continue outer;
        }
        return true;
      }
      return false;
    }

    // 解析 [s, e) 内连续的 protobuf 字段，返回每个字段的原始字节范围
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
        // field 3 是广告包：仅在含广告标记时整块丢弃
        if (kid.f === 3 && kid.w === 2 && hasMarker(body, kid.vs, kid.ve)) {
          removed = true;
          continue;
        }
        kept.push(body.subarray(kid.start, kid.end));
      }
      if (!removed) {
        parts.push(body.subarray(node.start, node.end));
        continue;
      }
      var inner = concat(kept);
      parts.push(body.subarray(node.start, node.tagEnd)); // 原样保留 field 2 的 tag
      parts.push(varintBytes(inner.length));              // 重算长度
      parts.push(inner);
      changed = true;
    }

    if (!changed) { $done({}); return; }
    $done({ body: concat(parts) });
  } catch (err) {
    $done({});
  }
})();
