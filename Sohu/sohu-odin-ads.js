// 手机搜狐网（m.sohu.com）· 内容接口信息流广告清理
// 运行时脚本名（Loon）：sohu-odin-ads.js
//
// 依据（2026-12-27 实测，抓包 capture 315，Loon 3.5.5 / iOS Safari）：
//   POST https://odin.sohu.com/odin/api/blockdata
//   POST https://odin.sohu.com/odin/api/a/blockdata
//   响应为 JSON：{ code, message, data: { "<tplCompKey>": { meta, fixed, list[], backups, dataSource, adExt } }, total, success, traceId }
//   - 广告条目位于 data.<key>.list[] 中，特征：source="pharaoh" 且 resourceData.adType 非空
//     （SOHUZH / BAIDUUNION 等，resourceData.adData 携带 creativeType / creatives[]：xps_picturetxt、
//      xps_normal_text_16、xps_focus、xps_h5_floating、xps_bannersingle、MixPic 等）。
//   - 同 block 的 backups 以「广告所在的 list 下标」为 key，存放该位置的正常内容兜底条目
//     （结构与本列表正常条目完全一致，客户端收到后挂在广告条目的 backupContent 上作为兜底）。
// 处理：把每个 list[] 中的广告条目替换为 backups[下标] 的兜底正常内容（没有兜底则移除），
//       并删除已消费的 backups 键；其余内容、meta、fixed 等字段保持原样；异常一律原样放行。

(function () {
  try {
    var raw = $response.body;
    if (typeof raw !== "string" || raw.length < 2) { $done({}); return; }

    var payload = JSON.parse(raw);
    if (!payload || typeof payload !== "object") { $done({}); return; }
    var dataMap = payload.data;
    if (!dataMap || typeof dataMap !== "object" || Array.isArray(dataMap)) { $done({}); return; }

    function isAdItem(it) {
      if (!it || typeof it !== "object" || Array.isArray(it)) return false;
      var rd = it.resourceData;
      if (rd && typeof rd === "object" && typeof rd.adType === "string" && rd.adType.length > 0) return true;
      return it.source === "pharaoh";
    }

    var changed = false;

    Object.keys(dataMap).forEach(function (key) {
      var block = dataMap[key];
      if (!block || typeof block !== "object" || !Array.isArray(block.list)) return;

      var backups = (block.backups && typeof block.backups === "object" && !Array.isArray(block.backups)) ? block.backups : null;
      var list = block.list;
      var out = [];
      var removed = 0;

      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        if (!isAdItem(item)) { out.push(item); continue; }

        removed++;
        var bk = backups ? backups[String(i)] : null;
        if (bk && typeof bk === "object" && !Array.isArray(bk) && !isAdItem(bk)) {
          out.push(bk);
          if (backups) delete backups[String(i)];
        }
      }

      if (removed > 0) {
        block.list = out;
        changed = true;
      }
    });

    if (!changed) { $done({}); return; }
    $done({ body: JSON.stringify(payload) });
  } catch (err) {
    $done({});
  }
})();
