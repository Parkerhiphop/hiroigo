export function isImeKey(event: {
  isComposing?: boolean;
  keyCode?: number;
  nativeEvent?: { isComposing?: boolean };
}): boolean {
  // Safari can report 229 after compositionend, when isComposing is already false.
  return Boolean(
    event.isComposing || event.nativeEvent?.isComposing || event.keyCode === 229,
  );
}
