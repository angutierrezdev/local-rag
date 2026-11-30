/**
 * Undo Latin-1 mojibake: UTF-8 bytes that were decoded as Latin-1 on upload
 * (multer's default), e.g. "GuiÌ\u0081a" for "Guía". Names that are not
 * mojibake are returned unchanged.
 */
export function repairMojibake(name: string): string {
  if (![...name].every((c) => c.charCodeAt(0) <= 0xff)) return name;
  const decoded = Buffer.from(name, "latin1").toString("utf8");
  return decoded.includes("\uFFFD") ? name : decoded;
}
