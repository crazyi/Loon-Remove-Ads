// 百度贴吧 · 吧内帖子列表（frs/page?cmd=301001）去广告与去卡片
// 运行时脚本名（Loon）：tieba-frspage-ads-v2.js
//
// 依据（2026-12-27 / 2026-12-31 实测，贴吧 23.0.1.0，请求 id 230853 / 240127 / 66371 / 66372 / 66408）：
//   POST https://tiebac.baidu.com/c/f/frs/page?cmd=301001&format=protobuf
//   响应为 protobuf（Content-Type: application/octet-stream，X_bd_data_type: msgpack,nginx）
//     顶层 field 1 = 6B 元数据
//     顶层 field 2 = 主体（LEN）
//       ├ field 2 重复 = 帖子/卡片条目；广告卡体积约 95KB，含
//       │                field 33 / field 30 广告 JSON（"ad_source_type"、"精选热推"）
//       ├ field 99 = 吧内营业弹窗（businessPopup）：标题「三分钟上手，全民掼蛋赢豪礼！」、
//       │            图片、跳转 qianhu.wejianzhan.com、businessPopup URL（2026-12-31 抓包）
//       ├ field 100 = 「240天SVIP限时领」度小满推广（link 指向 xindai.duxiaoman.com）
//       └ field 126 = 副卡片容器（LEN），内含 field 2 重复条目：
//                      普通卡片、话题卡（card_type=daily_topic_card，
//                      含 topic_id / 「曼联年度观赛记忆」/「去聊聊」）、
//                      「核心吧友专属」评分卡（card_type=bawu_feedback_card，
//                      含 "核心吧友专属" / 「请您为本吧氛围体验进行打分」 / feed_feedback_icon_list）、
//                      「本吧的人都在逛的热门吧」推荐卡（card_type=sideway_vertical，
//                      含 sideway_list / recomFids，字段 1 为该 card_type 字符串）
//   处理：
//     1) 删除主体中带广告标记的 field 2 条目；
//     2) 删除主体中 field 99（含 businessPopup 标记的营业弹窗）与
//        field 100（含 duxiaoman 标记的度小满推广）；
//     3) 删除 field 126 容器内带 bawuScoreCard / 核心吧友专属 / sideway_vertical / daily_topic_card 标记的 field 2 条目；
//   仅删除命中的条目并重算各级长度，其余字段字节原样保留。
//
// 注意：真机 Loon http-response(body) 脚本里 $response.body 是 Uint8Array，
//       全程做字节级 protobuf 读写，并以 Uint8Array 返回；解析异常一律原样放行。

(function () {
  var adMarkers = [], cardMarkers = [], popupMarkers = [], duxiaomanMarkers = [];
  try {
    adMarkers.push(new TextEncoder().encode("ad_source_type"));
    adMarkers.push(new TextEncoder().encode("精选热推"));
    cardMarkers.push(new TextEncoder().encode("bawuScoreCard"));
    cardMarkers.push(new TextEncoder().encode("核心吧友专属"));
    cardMarkers.push(new TextEncoder().encode("sideway_vertical"));
    cardMarkers.push(new TextEncoder().encode("daily_topic_card"));
    popupMarkers.push(new TextEncoder().encode("businessPopup"));
    duxiaomanMarkers.push(new TextEncoder().encode("duxiaoman"));
  } catch (e) {}

  try {
    var body = $response.body;
    if (!(body instanceof Uint8Array) || body.length < 16 || adMarkers.length === 0) {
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

    function hasAny(buf, s, e, pats) {
      for (var m = 0; m < pats.length; m++) {
        var pat = pats[m], n = pat.length;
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

    // 用新的子字段列表重建一个 LEN 消息：保留原标签字节，重算长度
    function rebuild(node, kept) {
      var inner = concat(kept);
      return [body.subarray(node.start, node.tagEnd), varintBytes(inner.length), inner];
    }

    // 过滤 node 的直接子字段；无删除时返回 null
    function filterKids(node, drop) {
      var kids = parseFields(body, node.vs, node.ve);
      if (!kids) return null;
      var kept = [], removed = false;
      for (var k = 0; k < kids.length; k++) {
        var kid = kids[k];
        if (drop(kid)) { removed = true; continue; }
        kept.push(body.subarray(kid.start, kid.end));
      }
      if (!removed) return null;
      return rebuild(node, kept);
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
      var keptMain = [], mainChanged = false;
      for (var k = 0; k < kids.length; k++) {
        var kid = kids[k];
        if (kid.f === 2 && kid.w === 2 && hasAny(body, kid.vs, kid.ve, adMarkers)) {
          mainChanged = true;
          continue;
        }
        if (kid.f === 99 && kid.w === 2 && hasAny(body, kid.vs, kid.ve, popupMarkers)) {
          mainChanged = true;
          continue;
        }
        if (kid.f === 100 && kid.w === 2 && hasAny(body, kid.vs, kid.ve, duxiaomanMarkers)) {
          mainChanged = true;
          continue;
        }
        if (kid.f === 126 && kid.w === 2) {
          var sub = filterKids(kid, function (g) {
            return g.f === 2 && g.w === 2 && hasAny(body, g.vs, g.ve, cardMarkers);
          });
          if (sub) {
            for (var s = 0; s < sub.length; s++) keptMain.push(sub[s]);
            mainChanged = true;
            continue;
          }
        }
        keptMain.push(body.subarray(kid.start, kid.end));
      }
      if (!mainChanged) {
        parts.push(body.subarray(node.start, node.end));
        continue;
      }
      var mainParts = rebuild(node, keptMain);
      for (var p = 0; p < mainParts.length; p++) parts.push(mainParts[p]);
      changed = true;
    }

    if (!changed) { $done({}); return; }
    $done({ body: concat(parts) });
  } catch (err) {
    $done({});
  }
})();
