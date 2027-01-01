/** Opens the method search in the header, as Ctrl K does. */
export function openSearch(): void {
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "k", ctrlKey: true, cancelable: true }),
  );
}
