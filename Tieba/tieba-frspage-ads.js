// 百度贴吧 · 吧内帖子列表（frs/page?cmd=301001）「精选热推」信息流去广告
// 运行时脚本名（Loon）：tieba-frspage-ads.js
//
// 依据（2026-12-27 实测，贴吧 23.0.1.0，请求 id 230853）：
//   POST https://tiebac.baidu.com/c/f/frs/page?cmd=301001&format=protobuf
//   响应为 protobuf（Content-Type: application/octet-stream，X_bd_data_type: msgpack,nginx）
//     顶层 field 1 = 6B 元数据
//     顶层 field 2 = 主体（LEN）
//       └ field 2 重复 = 帖子/卡片条目；广告卡体积约 95KB，含
//                        field 24 / field 33 广告 JSON（"ad_source_type"、"精选热推"）
//   处理：仅删除主体中的 field 2 条目，且该条目字节内必须含广告标记，防误删正常帖子。
//
// 注意：真机 Loon http-response(body) 脚本里 $response.body 是 Uint8Array，
//       全程做字节级 protobuf 读写，并以 Uint8Array 返回；解析异常一律原样放行。

(function () {
  var markers = [];
  try { markers.push(new TextEncoder().encode("ad_source_type")); } catch (e) {}
  try { markers.push(new TextEncoder().encode("精选热推")); } catch (e) {}

  try {
    var body = $response.body;
    if (!(body instanceof Uint8Array) || body.length < 16 || markers.length === 0) {
      $done({}); return;
    }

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
      for (var m = 0; m < markers.length; m++) {
        var pat = markers[m], n = pat.length;
        if (e - s < n) continue;
        outer: for (var i = s; i <= e - n; i++) {
          for (var j = 0; j < n; j++) {
            if (buf[i + j] !== pat[j]) continue outer;
          }
          return true;
        }
      }
      return false;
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
        if (kid.f === 2 && kid.w === 2 && hasMarker(body, kid.vs, kid.ve)) {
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
