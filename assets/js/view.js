/*
 * 界面渲染：取景器状态、扫描结果、历史列表。
 *
 * 不碰扫描逻辑，只负责把状态画出来 —— 装配层决定什么时候画什么。
 * 标记使用 Esc UI 的组件类，同时保留 .history-item / .tag 作为测试钩子。
 */

var CAM_BADGE = {
  scanning: "esc-badge esc-badge--mono esc-badge--ok",
  starting: "esc-badge esc-badge--mono esc-badge--warn",
  error: "esc-badge esc-badge--mono esc-badge--danger",
  off: "esc-badge esc-badge--mono esc-badge--outline"
};

var STATUS_DOT = {
  scanning: "esc-dot esc-dot--ok esc-dot--pulse",
  starting: "esc-dot esc-dot--warn",
  error: "esc-dot esc-dot--danger",
  off: "esc-dot"
};

export function createView(el) {

  var noteText = el.note.querySelector("[data-note-text]");
  var noteIcon = el.note.querySelector("#note-icon use");
  var noteTitle = el.note.querySelector("[data-note-title]");

  function note(text, isError) {
    if (noteText) noteText.textContent = text;
    else el.note.textContent = text;
    if (noteTitle) {
      noteTitle.textContent = isError ? "无法开始扫描" : (text.indexOf("正在启动") === 0 ? "请稍候" : "准备扫描");
    }
    if (isError) el.note.dataset.tone = "danger";
    else delete el.note.dataset.tone;
    if (noteIcon) noteIcon.setAttribute("href", isError ? "#i-alert" : "#i-qr");
    el.note.style.display = text ? "" : "none";
  }

  function syncHistoryCount(count) {
    if (el.historyCount) el.historyCount.textContent = String(count);
    if (el.historyEmpty) el.historyEmpty.hidden = count > 0;
    if (el.history) el.history.hidden = count === 0;
  }

  function addTag(text, modifier) {
    var tag = document.createElement("span");
    tag.className = "esc-badge esc-badge--pill tag" + (modifier ? " " + modifier : "");
    tag.textContent = text;
    el.resultTags.appendChild(tag);
  }

  return {
    note: note,

    /* 取景器上那层提示只在没有画面时需要 */
    showVideo: function (visible) {
      el.note.style.display = visible ? "none" : "";
      el.viewfinder.classList.toggle("live", visible);
    },

    mirrored: function (on) {
      el.video.classList.toggle("mirrored", Boolean(on));
    },

    /* tone: scanning / starting / error / off —— 同时同步状态栏 */
    camState: function (text, tone) {
      el.camState.textContent = text;
      el.camState.className = CAM_BADGE[tone] || CAM_BADGE.off;
      if (el.statusDot) el.statusDot.className = STATUS_DOT[tone] || STATUS_DOT.off;
      if (el.statusText) el.statusText.textContent = text;
    },

    stat: function (text) {
      /* Keep the legacy test hook while feeding the new KPI strip. */
      el.stat.textContent = text;
      var match = String(text).match(/([\d,]+)\s*帧\s*\/\s*([\d,]+)\s*次命中/);
      if (match) {
        var frames = document.getElementById("frames");
        var hits = document.getElementById("hits");
        if (frames) frames.textContent = match[1];
        if (hits) hits.textContent = match[2];
      }
    },
    resultMeta: function (text) { el.resultMeta.textContent = text; },

    clearResult: function () {
      el.result.textContent = "尚未扫到内容";
      el.result.classList.add("is-empty");
      el.resultTags.innerHTML = "";
      el.resultMeta.textContent = "";
      if (el.resultFormat) el.resultFormat.textContent = "—";
      if (el.resultSymbology) el.resultSymbology.textContent = "—";
      el.copy.disabled = true;
      el.open.disabled = true;
    },

    showResult: function (item) {
      el.result.textContent = item.text;
      el.result.classList.remove("is-empty");
      el.resultMeta.textContent = item.format || "";
      if (el.resultFormat) el.resultFormat.textContent = item.format || "—";
      if (el.resultSymbology) el.resultSymbology.textContent = item.symbology || "—";
      el.resultTags.innerHTML = "";
      if (isLink(item.text)) addTag("可打开链接", "esc-badge--accent");
      el.copy.disabled = false;
      el.open.disabled = !isLink(item.text);
    },

    renderHistory: function (items, onPick) {
      el.history.innerHTML = "";
      items.forEach(function (item) {
        var row = document.createElement("button");
        row.type = "button";
        row.className = "esc-list__item history-item";
        row.title = item.text;

        var lead = document.createElement("span");
        lead.className = "esc-list__lead";
        lead.innerHTML = '<svg class="esc-i esc-i--sm" aria-hidden="true"><use href="#i-qr"></use></svg>';

        var body = document.createElement("span");
        body.className = "esc-list__body";

        var title = document.createElement("span");
        title.className = "esc-list__title";
        title.textContent = item.text;
        body.appendChild(title);

        if (item.format) {
          var sub = document.createElement("span");
          sub.className = "esc-list__sub";
          sub.textContent = item.format;
          body.appendChild(sub);
        }

        var time = document.createElement("time");
        time.className = "esc-list__trail esc-mono";
        time.textContent = item.clock;

        row.appendChild(lead);
        row.appendChild(body);
        row.appendChild(time);
        row.addEventListener("click", function () { onPick(item); });
        el.history.appendChild(row);
      });
      syncHistoryCount(items.length);
    },

    /* 按钮上短暂显示反馈，然后还原。只改 [data-flash] 标签，不破坏图标。 */
    flash: function (button, text, ms) {
      var target = button.querySelector("[data-flash]") || button;
      var original = target.textContent;
      target.textContent = text;
      setTimeout(function () { target.textContent = original; }, ms || 1400);
    }
  };
}

export function isLink(text) {
  return /^https?:\/\//i.test(String(text || "").trim());
}
