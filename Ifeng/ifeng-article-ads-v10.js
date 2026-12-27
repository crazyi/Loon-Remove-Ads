// 凤凰网移动端文章页（*.ifeng.com/c/<base62Id>，原创/资讯/娱乐等频道）· 去广告
// 运行时脚本名（Loon）：ifeng-article-ads.js  版本：v10（20261227）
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
//   4) 文章底部「热点新闻」列表：由 `allData.hotNews`（新闻）+ `allData.fiction`（翻阅小说导流，
//      `m.yc.ifeng.com/book/...`）混排渲染。按用户要求从 hotNews 移除标题命中黑名单
//      （`/乌前高官/`）的条目；同时过滤 fiction 中 yc.ifeng.com/book 的小说导流条目。
//   5) 正文底部原生分享区 `div.index_share_box_*`：`li[data-app="sinaWeibo"]`（微博）与
//      `li[data-app="QZone"]`（QQ空间），按用户要求整块隐藏。
//   6) 责编信息下方、热门评论上方的两列滚动热词条：`div.index_hot_box_FPW2f`（内为
//      `div.index_hot_spots_GWVuW` 两项，如「工信部：明年开展电信资费方案清理规范专项」
//      「2028蓝营推谁出来选？…」），占用 50px 高。
//   7) 热门评论下方的推荐信息流（2026-12-27 11:00 用户确认「文章页的」）：
//      三个 `section.index_block_vO6iV`——「独家原创」（y≈9204）、「财经信源」（y≈9859）、
//      「科技精选」（y≈10467），以及更下方 `<setion aria-label="热点新闻" class="index_hot_box_OH3P-">`
//      （y≈11171，原由 allData.hotNews + fiction 渲染）。按用户要求从「独家原创」起整块隐藏，
//      保留其上的正文与「热门评论」。只隐藏三个 section 即可让其无类外层容器自然塌缩，
//      不使用 `:has()`，避免老 WebKit 因不识别该伪类而丢弃整条 CSS。
//   8) 版权声明（2026-12-27 11:15 用户要求去掉「版权申明和特别声明」）：
//      - 声明文本块：`<setion aria-label="版权声明" class="index_copyRight_pkaVc">`（站方标签拼写为
//        setion），含「特别声明：以上作品内容…大风号…」与英文 Notice，灰底 #f5f5f5，高约 225px；
//        其灰盒实际延伸到「责任编辑」行顶部约 13px，视觉上像半透明悬浮框遮住责任编辑，隐藏后一并消失；
//      - 正文末尾版权提示图：`<p class="detailPic"><img src="..._size71_w1080_h119.png"></p>`
//        （红凤凰 logo +「版权声明：文章为凤凰网独家版权所有，禁止转载！」）。
// 处理：
//   - 清空 allData 中的广告配置字符串字段；过滤 hotNews 黑名单条目与 fiction 小说导流；
//   - 在 </head> 前注入样式：隐藏上述「打开 app」按钮/导流条/图片浮层/分享区/滚动热词条/评论区下方推荐信息流/版权声明块与版权提示图、自动展开全文；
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

    // 热点新闻黑名单（按标题匹配，按需增删）
    var HOT_BLACKLIST = /乌前高官/;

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
            // 1b) 过滤热点新闻黑名单条目
            if (Array.isArray(obj.hotNews)) {
              var keptHot = [];
              for (var h = 0; h < obj.hotNews.length; h++) {
                var hn = obj.hotNews[h];
                var ht = hn && typeof hn.title === "string" ? hn.title : "";
                if (HOT_BLACKLIST.test(ht)) { touched = true; continue; }
                keptHot.push(hn);
              }
              obj.hotNews = keptHot;
            }
            // 1c) 过滤文章页热点新闻中的翻阅小说导流（yc.ifeng.com/book）
            if (Array.isArray(obj.fiction)) {
              var keptFic = [];
              for (var f = 0; f < obj.fiction.length; f++) {
                var fit = obj.fiction[f];
                var fu = fit && typeof fit.url === "string" ? fit.url : "";
                if (/yc\.ifeng\.com\/book\//.test(fu)) { touched = true; continue; }
                keptFic.push(fit);
              }
              obj.fiction = keptFic;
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
        // 正文底部分享区（微博 / QQ空间）
        'div[class*="index_share_box_"],li[data-app="sinaWeibo"],li[data-app="QZone"]{display:none!important}' +
        // 滚动热词条（工信部 / 2028蓝营…）与评论区下方「热点新闻」区
        '[class*="index_hot_box_"],[class*="index_hot_spots_"]{display:none!important}' +
        // 热门评论下方推荐信息流：「独家原创」「财经信源」「科技精选」
        'section[class*="index_block_"]{display:none!important}' +
        // 版权声明：特别声明文本块（含英文 Notice）与正文末尾红凤凰版权提示图
        'setion[aria-label="版权声明"],section[aria-label="版权声明"]{display:none!important}' +
        'section[aria-label="正文"] p.detailPic:has(>img[src*="_w1080_h119."]){display:none!important}' +
        'section[aria-label="正文"] p.detailPic>img[src*="_w1080_h119."]{display:none!important}' +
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
