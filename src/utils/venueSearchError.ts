export function venueSearchFailureMessage(error: unknown, en: boolean) {
  const code = error instanceof Error ? error.message : "";
  if (code === "PLACE_SEARCH_RATE_LIMITED")
    return en
      ? "Search is being rate limited. Please wait a moment, then try again."
      : "地点查询触发频率限制，请稍候再试。";
  if (code === "VENUE_PROVIDER_TIMEOUT")
    return en
      ? "Search timed out. You can try again or enter the venue manually."
      : "地点查询超时，请重试或手动填写场馆。";
  if (code === "PLACE_SEARCH_NETWORK_ERROR")
    return en
      ? "The map service could not be reached. Check your connection or enter the venue manually."
      : "无法连接地点服务，请检查网络或手动填写场馆。";
  if (code === "PLACE_SEARCH_PROVIDER_UNAVAILABLE")
    return en
      ? "The map service is temporarily unavailable. You can enter the venue manually."
      : "地点服务暂时不可用，你可以手动填写场馆。";
  if (code === "PLACE_SEARCH_INVALID_RESPONSE")
    return en
      ? "The map service returned an invalid response. You can enter the venue manually."
      : "地点服务返回了无效数据，你可以手动填写场馆。";
  return en
    ? "Search is temporarily unavailable. You can still move the map or enter the venue manually."
    : "地点搜索服务暂时不可用，你仍可以拖动地图或手动填写场馆。";
}
