/* ==========================================================================
   光影工具箱 · 工具主页（陈列 5 款现场摄影工具，点击即用）
   ========================================================================== */
(function (root) {
  'use strict';

  function render(mount, ctx) {
    var readyTools = root.PhotoToolbox.getTools().filter(function (t) {
      return t.group !== 'home';
    });

    mount.innerHTML =
      '<section class="home-hero">' +
        '<div>' +
          '<span class="home-hero-badge">现场外拍 · 离线可用</span>' +
          '<h1 class="home-hero-title">光影工具箱</h1>' +
          '<p class="home-hero-desc">聚合慢门曝光、景深超焦距、延时拍摄、星空防拖线、画幅等效换算及火烧云与星图查询，点击下方卡片即可开始使用。</p>' +
        '</div>' +
      '</section>' +

      '<section class="home-grid" id="homeToolGrid" aria-label="摄影工具列表">' +
        readyTools.map(function (tool) {
          return (
            '<button type="button" class="tool-tile" data-open-tool="' + tool.id + '">' +
              '<div class="tool-tile-head">' +
                '<span class="tool-tile-icon" aria-hidden="true">' + (tool.icon || '◆') + '</span>' +
                '<span class="tool-tile-tag">' + (tool.category || '摄影工具') + '</span>' +
              '</div>' +
              '<h2 class="tool-tile-title">' + tool.name + '</h2>' +
              '<p class="tool-tile-desc">' + (tool.homeDesc || tool.shortDesc || '') + '</p>' +
              '<div class="tool-tile-foot">' +
                '<span class="tool-tile-features">' + (tool.highlights || '') + '</span>' +
                '<span class="tool-tile-enter">' + (tool.externalUrl ? '前往查询 ↗' : '立即使用 →') + '</span>' +
              '</div>' +
            '</button>'
          );
        }).join('') +
      '</section>' +

      '<footer class="home-disclaimer">' +
        '<span>数据仅供参考，网站作者FXZJLB，问题反馈QQ1626765235</span>' +
      '</footer>';

    mount.querySelectorAll('button[data-open-tool]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ctx.navigate(btn.getAttribute('data-open-tool'));
      });
    });
  }

  root.PhotoToolbox.registerTool({
    id: 'home',
    name: '工具主页',
    shortDesc: '全部摄影工具',
    icon: '⊞',
    group: 'home',
    render: render
  });
})(window);
