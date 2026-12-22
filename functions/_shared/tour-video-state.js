export function videoEnabledPatchValue(data) {
  if (!data || !Object.prototype.hasOwnProperty.call(data, "video_enabled")) return null;
  return data.video_enabled === false ? 0 : 1;
}

export function shouldShowTourVideo(tour) {
  return Boolean(String(tour?.video_url || "").trim()) && Number(tour?.video_enabled) !== 0;
}
