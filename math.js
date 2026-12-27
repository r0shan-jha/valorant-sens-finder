"use strict";

// Angles are in degrees. Yaw grows to the right, pitch grows upward.

function toRad(deg) {
  return deg * Math.PI / 180;
}

function degreesPerCount(sens) {
  return 0.07 * sens;
}

function edpi(dpi, sens) {
  return dpi * sens;
}

function cmPer360(dpi, sens) {
  return 360 * 2.54 / (0.07 * sens * dpi);
}

function roundSens(sens) {
  return Math.round(sens * 1000) / 1000;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function wrapDeg(d) {
  return ((d + 180) % 360 + 360) % 360 - 180;
}

// Haversine form. It stays accurate for the small angles used in hit tests.
function angleBetween(yaw1, pitch1, yaw2, pitch2) {
  const sinPitch = Math.sin(toRad(pitch2 - pitch1) / 2);
  const sinYaw = Math.sin(toRad(yaw2 - yaw1) / 2);
  const h = sinPitch * sinPitch +
    Math.cos(toRad(pitch1)) * Math.cos(toRad(pitch2)) * sinYaw * sinYaw;
  return 2 * Math.asin(Math.sqrt(clamp(h, 0, 1))) * 180 / Math.PI;
}

function project(yaw, pitch, camYaw, camPitch, width, height) {
  const focal = (width / 2) / Math.tan(toRad(51.5));
  const dYaw = toRad(yaw - camYaw);
  const p = toRad(pitch);
  const c = toRad(camPitch);

  // Direction after the camera yaw rotation: right, up, forward.
  const right = Math.cos(p) * Math.sin(dYaw);
  const up = Math.sin(p);
  const forward = Math.cos(p) * Math.cos(dYaw);

  // Then the camera pitch rotation.
  const camUp = up * Math.cos(c) - forward * Math.sin(c);
  const depth = up * Math.sin(c) + forward * Math.cos(c);

  const visible = depth > 1e-6;
  const divisor = Math.abs(depth) > 1e-6 ? depth : 1e-6;
  return {
    x: width / 2 + focal * right / divisor,
    y: height / 2 - focal * camUp / divisor,
    visible: visible,
    focal: focal
  };
}
