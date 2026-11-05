/*
 * 摄像头：取流、抓帧、开关手电筒。
 *
 * 抓帧是先把 video 画到 canvas 再取像素，并且降采样 —— 解码耗时和像素数
 * 基本成正比，把 1920 宽压到 640 宽能快一个量级，而码本身不需要那么高的分辨率。
 */

var GRAB_WIDTH = 640;

export function createCamera(video) {
  var stream = null;
  var track = null;

  function release() {
    if (stream) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    track = null;
    if (video) video.srcObject = null;
  }

  return {
    isRunning: function () { return Boolean(stream); },

    label: function () { return track && track.label ? track.label : ""; },

    deviceId: function () {
      if (!track || !track.getSettings) return "";
      return track.getSettings().deviceId || "";
    },

    /* facing: "environment" 后置 / "user" 前置 / deviceId 指定设备 */
    start: async function (choice) {
      release();
      var video3 = choice && choice.deviceId
        ? { deviceId: { exact: choice.deviceId } }
        : { facingMode: { ideal: (choice && choice.facing) || "environment" } };

      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: video3 });
      track = stream.getVideoTracks()[0];
      video.srcObject = stream;
      await video.play();
      return track;
    },

    stop: release,

    /* torch 只在部分 Android Chrome 上存在，桌面和 iOS 基本没有 */
    supportsTorch: function () {
      if (!track || !track.getCapabilities) return false;
      return Boolean(track.getCapabilities().torch);
    },

    setTorch: async function (on) {
      if (!track || !track.applyConstraints) return false;
      try {
        await track.applyConstraints({ advanced: [{ torch: Boolean(on) }] });
        return true;
      } catch (e) {
        return false;
      }
    },

    grab: function (canvas, ctx) {
      var vw = video.videoWidth, vh = video.videoHeight;
      if (!vw || !vh) return null;
      var scale = Math.min(1, GRAB_WIDTH / vw);
      var w = Math.max(1, Math.round(vw * scale));
      var h = Math.max(1, Math.round(vh * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.drawImage(video, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h);
    }
  };
}

/* 需要先拿到权限，label 才是可读的设备名（否则是空字符串） */
export async function listCameras() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
  var devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter(function (d) { return d.kind === "videoinput"; });
}
