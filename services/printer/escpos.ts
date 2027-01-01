// Use printable ASCII only so user text cannot inject ESC/POS commands.
export function ascii(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ").replace(/[–—]/g, "-").replace(/[^\x20-\x7e]/gu, "?").trim();
}

export function wrap(text: string, width: number) {
  const lines: string[] = [];
  let rest = ascii(text);
  while (rest.length > width) {
    const space = rest.lastIndexOf(" ", width);
    const end = space > 0 ? space : width;
    lines.push(rest.slice(0, end));
    rest = rest.slice(end).trimStart();
  }
  if (rest) lines.push(rest);
  return lines;
}

export class EscPos {
  private bytes = [27, 64, 27, 77, 0]; // Initialize, font A

  line(text: string, bold = false) {
    if (bold) this.bytes.push(27, 69, 1);
    for (const char of text) this.bytes.push(char.charCodeAt(0));
    this.bytes.push(10);
    if (bold) this.bytes.push(27, 69, 0);
  }

  finish(cut: boolean) {
    this.bytes.push(10, 10, 10, 10);
    if (cut) this.bytes.push(29, 86, 0);
    return this.bytes;
  }
}
