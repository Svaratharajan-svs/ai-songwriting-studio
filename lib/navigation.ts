export function navigateWithLoader() {
  window.dispatchEvent(new Event("app:navigation-start"));
}