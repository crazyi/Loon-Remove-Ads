// 凤凰网移动端文章页（*.ifeng.com/c/<base62Id>，原创/资讯/娱乐等频道）· 去广告
// 运行时脚本名（Loon）：ifeng-article-ads.js  版本：v1（20261227）
//
// 依据（2026-12-27 实测 https://original.ifeng.com/c/8zAz4m2Yq9T）：
//   1) 文章页 HTML 内嵌 `var allData = {...}`，含广告位配置字段（adHead/adBody/*Ad/*Ad0..2），
//      页面内嵌广告 SDK 按这些字段在正文中插入广告卡（textListAd 206px 高）与悬浮广告位（[c] 占位）；
//      清空这些配置后广告占位不再生成（[c] 占位另由样式兜底隐藏）。
//   2) 正文截断：「点击展开全文」由 React 组件在正文高度 > 800px 时给
//      `section[aria-label="正文"]` 加内联 `height:800px; overflow:hidden` 并渲染遮罩/提示；
//      正文全文本就在 DOM 内，因此用样式 `height:auto!important; overflow:visible!important`
//      直接展开全文，并隐藏遮罩 `index_more_*`/`index_mask_*` 与提示 `index_tip_*`
//      （绕过点击后可能出现的 APP 引导层）。
//   3) 「打开 app 阅读更多精彩内容」按钮：`div.index_link_wek7z > div.index_linkButton_0zHJ9`；
//      底部固定 APP 导流条：`section[aria-label="相关阅读"]`（含「打开」按钮与下载链接）；
//      图片上的「打开凤凰新闻，查看更多高清图片」浮层 `.callUpBox`。
// 处理：
//   - 清空 allData 中的广告配置字符串字段；
//   - 在 </head> 前注入样式：隐藏上述「打开 app」按钮/导流条/图片浮层、自动展开全文；
//   - 非文章页（无「正文」标记）、无 allData、解析失败或无需改动时原样放行。

(function () {
  try {
    var html = $response.body;
    if (typeof html !== "string" || html.length < 1024) { $done({}); return; }
    if (html.indexOf('aria-label="正文"') === -1) { $done({}); return; }

    var changed = false;

    function findJsonEnd(src, start) {
      var depth = 0, inStr = false, esc = false;
      for (var i = start; i < src.length; i++) {
        var c = src.charAt(i);
        if (inStr) {
          if (esc) esc = false;
          else if (c === "\\") esc = true;
          else if (c === '"') inStr = false;
          continue;
        }
        if (c === '"') inStr = true;
        else if (c === "{" || c === "[") depth++;
        else if (c === "}" || c === "]") { depth--; if (depth === 0) return i + 1; }
      }
      return -1;
    }

    // 1) 清空 allData 中的广告位配置（adHead / adBody / *Ad / *Ad0..9）
    var marker = "var allData = ";
    var mi = html.indexOf(marker);
    if (mi !== -1) {
      var start = mi + marker.length;
      while (start < html.length && /\s/.test(html.charAt(start))) start++;
      if (html.charAt(start) === "{") {
        var end = findJsonEnd(html, start);
        if (end !== -1) {
          var obj = null;
          try { obj = JSON.parse(html.slice(start, end)); } catch (e) { obj = null; }
          if (obj && typeof obj === "object") {
            var touched = false;
            var keys = Object.keys(obj);
            for (var i = 0; i < keys.length; i++) {
              var key = keys[i];
              if (/^(adHead|adBody|.*Ad\d*)$/.test(key) && typeof obj[key] === "string" && obj[key] !== "") {
                obj[key] = "";
                touched = true;
              }
            }
            if (touched) {
              var jsonText = JSON.stringify(obj).replace(/<\//g, "<\\/");
              html = html.slice(0, start) + jsonText + html.slice(end);
              changed = true;
            }
          }
        }
      }
    }

    // 2) 注入样式：隐藏「打开 app」按钮/底部导流条/图片浮层，自动展开全文，隐藏广告占位
    var STYLE_ID = "ifeng-article-remove-ads";
    if (html.indexOf('id="' + STYLE_ID + '"') === -1) {
      var style = '<style id="' + STYLE_ID + '">' +
        // 「打开 app 阅读更多精彩内容」按钮（连同其外层容器）
        'div[class*="index_link_"]:has(>div[class*="index_linkButton_"]),' +
        'div[class*="index_link_wek7z"],div[class*="index_linkButton_0zHJ9"]{display:none!important}' +
        // 底部固定「相关阅读」APP 导流条（含「打开」按钮）
        'section[aria-label="相关阅读"],section[class*="index_bottom_box_"]{display:none!important}' +
        // 自动展开全文：取消 800px 截断与遮罩/提示
        'section[aria-label="正文"]{height:auto!important;overflow:visible!important}' +
        'section[aria-label="正文"] [class*="index_more_"],section[aria-label="正文"] [class*="index_mask_"]{display:none!important}' +
        'section[aria-label="正文"]~div[class*="index_tip_"],div[class*="index_tip_nAXAc"]{display:none!important}' +
        // 图片点击后的「打开凤凰新闻」浮层与广告位占位
        '.callUpBox,.callUpBoxTitle,[c]{display:none!important}' +
        '</style>';
      var headEnd = html.indexOf("</head>");
      if (headEnd !== -1) {
        html = html.slice(0, headEnd) + style + html.slice(headEnd);
        changed = true;
      }
    }

    if (!changed) { $done({}); return; }
    $done({ body: html });
  } catch (err) {
    $done({});
  }
})();
