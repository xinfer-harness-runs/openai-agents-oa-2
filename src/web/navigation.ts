// Preserve the microphone and unlocked audio output across the seating flow.
export function enterTable(url: string, replace = false) {
  if (replace) history.replaceState(null, '', url)
  else history.pushState(null, '', url)
  window.dispatchEvent(new Event('table-route'))
}
window.addEventListener('popstate', () => location.reload())
