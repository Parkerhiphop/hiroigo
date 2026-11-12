export class DuplicateClipError extends Error {
  constructor() {
    super("duplicate audio clip");
    this.name = "DuplicateClipError";
  }
}
