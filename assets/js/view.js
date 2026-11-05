/*
 * 界面渲染：取景器状态、扫描结果、历史列表。
 *
 * 不碰扫描逻辑，只负责把状态画出来 —— 装配层决定什么时候画什么。
 */

export function createView(el) {

  function note(text, isError) {
    el.note.textContent = text;
    el.note.classList.toggle("error", Boolean(isError));
    el.note.style.display = text ? "" : "none";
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

    camState: function (text) { el.camState.textContent = text; },
    stat: function (text) { el.stat.textContent = text; },
    resultMeta: function (text) { el.resultMeta.textContent = text; },

    clearResult: function () {
      el.result.textContent = "尚未扫到内容";
      el.resultTags.innerHTML = "";
      el.resultMeta.textContent = "";
      el.copy.disabled = true;
      el.open.disabled = true;
    },

    showResult: function (item) {
      el.result.textContent = item.text;
      el.resultMeta.textContent = item.format || "";
      el.resultTags.innerHTML = "";
      [["码制", item.format], ["归类", item.symbology]]
        .filter(function (pair) { return pair[1]; })
        .forEach(function (pair) {
          var tag = document.createElement("span");
          tag.className = "tag";
          tag.textContent = pair[0] + " " + pair[1];
          el.resultTags.appendChild(tag);
        });
      el.copy.disabled = false;
      el.open.disabled = !isLink(item.text);
    },

    renderHistory: function (items, onPick) {
      el.history.innerHTML = "";
      items.forEach(function (item) {
        var row = document.createElement("div");
        row.className = "history-item";
        row.title = item.text;

        var time = document.createElement("time");
        time.textContent = item.clock;

        var text = document.createElement("span");
        text.textContent = item.text;

        row.appendChild(time);
        row.appendChild(text);
        row.addEventListener("click", function () { onPick(item); });
        el.history.appendChild(row);
      });
    },

    /* 按钮上短暂显示反馈，然后还原 */
    flash: function (button, text, ms) {
      var original = button.textContent;
      button.textContent = text;
      setTimeout(function () { button.textContent = original; }, ms || 1400);
    }
  };
}

export function isLink(text) {
  return /^https?:\/\//i.test(String(text || "").trim());
}
