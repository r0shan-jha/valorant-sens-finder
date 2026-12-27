"use strict";

function createInput(canvas, handlers) {
  let raw = true;

  function isLocked() {
    return document.pointerLockElement === canvas;
  }

  // Returns a promise that settles like the browser's request, or null when
  // the browser gives no promise.
  function request(options) {
    try {
      const reply = options ? canvas.requestPointerLock(options) : canvas.requestPointerLock();
      return reply && typeof reply.then === "function" ? reply : null;
    } catch (error) {
      return Promise.reject(error);
    }
  }

  function lock() {
    const reply = request({ unadjustedMovement: true });
    if (reply === null) {
      // Browsers without the promise ignore the option, so Windows acceleration may be on.
      raw = false;
      return;
    }
    reply.then(function () {
      raw = true;
    }, function (error) {
      // Other rejections, such as a request made too soon after Esc, need another click.
      if (!error || error.name !== "NotSupportedError") return;
      raw = false;
      const second = request(null);
      if (second) second.then(null, function () {});
    });
  }

  function unlock() {
    if (isLocked()) document.exitPointerLock();
  }

  document.addEventListener("mousemove", function (event) {
    if (isLocked()) handlers.onMove(event.movementX, event.movementY, event.timeStamp);
  });

  document.addEventListener("mousedown", function (event) {
    if (event.button === 0 && isLocked()) handlers.onShoot();
  });

  document.addEventListener("pointerlockchange", function () {
    handlers.onLockChange(isLocked());
  });

  return {
    lock: lock,
    unlock: unlock,
    isLocked: isLocked,
    isRaw: function () { return raw; }
  };
}
