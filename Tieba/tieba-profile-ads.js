// 百度贴吧 · 「我的」页去推广（/c/u/user/profile）
// 运行时脚本名（Loon）：tieba-profile-ads.js
//
// 依据（2026-12-30 抓包，贴吧 23.0.1.0，capture 324，请求 id 32775 等 11 次，原始响应 31,960 B）：
//   POST https://tiebac.baidu.com/c/u/user/profile（application/x-javascript;charset=utf-8，JSON）
//   - vip_banner.title = "成为贴吧会员" / button_lable = "立即开通"：顶部「成为贴吧会员」横幅。
//   - zone_info 为「我的」页模块列表，按 type 区分：
//       type="commerce" → commerce.commerce = [现金红包 50元, 200000元 额度, 240天 SVIP会员卡]，即「度小满钱包」卡；
//       type="banner"   → banner.banner_list[0]（跳转 mine/duxiaoman → xindai.duxiaoman.com），
//                         即底部「限时送240天贴吧SVIP」活动横幅；
//       type="game"     → game.game = [游戏大厅, 下载管理]，即「游戏专区」；
//       type="common_func"    → 常用功能（我的收藏/我的点赞/浏览历史/装扮中心/小应用、兑换商城/做任务赚贴贝/印记中心）；
//       type="auxiliary_func" → 底部辅助功能（创建吧/会员中心/服务中心/隐私设置/举报记录/我的订单/社区公约/查看全部）。
//   - duxiaoman_entry / namoaixud_entry / finance_tab：度小满借钱、钱包营销入口配置（金额 200,000、去查看等）。
//   处理：删除 vip_banner、duxiaoman_entry、namoaixud_entry、finance_tab 与 duxiaoman 键；
//         zone_info 仅保留 common_func 与 auxiliary_func 分区。
//         保留顶部数据（user）、常用功能与底部辅助功能，不动其它字段。

(function () {
  try {
    var raw = $response.body;
    if (typeof raw !== "string" || raw.length < 2) { $done({}); return; }

    var data = JSON.parse(raw);
    if (!data || typeof data !== "object") { $done({}); return; }

    var changed = false;

    var DROP_KEYS = ["vip_banner", "duxiaoman", "duxiaoman_entry", "namoaixud_entry", "finance_tab"];
    for (var i = 0; i < DROP_KEYS.length; i++) {
      var k = DROP_KEYS[i];
      if (Object.prototype.hasOwnProperty.call(data, k)) {
        delete data[k];
        changed = true;
      }
    }

    var KEEP_ZONES = { "common_func": true, "auxiliary_func": true };
    if (Array.isArray(data.zone_info)) {
      var keptZones = data.zone_info.filter(function (z) {
        return !!(z && KEEP_ZONES[z.type]);
      });
      if (keptZones.length !== data.zone_info.length) {
        data.zone_info = keptZones;
        changed = true;
      }
    }

    if (!changed) { $done({}); return; }
    $done({ body: JSON.stringify(data) });
  } catch (err) {
    $done({});
  }
})();
