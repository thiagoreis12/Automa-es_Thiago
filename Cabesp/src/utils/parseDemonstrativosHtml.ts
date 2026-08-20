/** Extrai hrefs de Download Xml do HTML retornado pelo POST /Demonstrativos. */
export function extrairLinksDownloadXml(html: string): string[] {
  const found = new Set<string>();

  const patterns = [
    /href=["']([^"']*DownloadDemonstrativo(?:AnaliseConta|Pagamento)[^"']*)["']/gi,
    /href=["']([^"']*DownloadDemonstrativo[^"']*)["']/gi,
  ];

  for (const re of patterns) {
    for (const m of html.matchAll(re)) {
      const href = m[1].trim();
      if (href && !href.startsWith('#')) found.add(href);
    }
  }

  return [...found];
}

export function extrairProtocoloDoHref(href: string): string {
  const candidatos = [
    /numerosProtocolo(?:%5B0%5D|\[0\])=(\d+)/i,
    /numeroProtocolo=(\d+)/i,
    /numeroDemonstrativo=(\d+)/i,
    /idDemonstrativo=(\d+)/i,
    /[?&]data=(\d{4}-\d{2}-\d{2})/i,
    /[?&]id=(\d+)/i,
    /(\d{5,})/,
  ];
  for (const re of candidatos) {
    const m = href.match(re);
    if (m) return m[1];
  }
  let hash = 0;
  for (let i = 0; i < href.length; i++) {
    hash = (hash * 31 + href.charCodeAt(i)) >>> 0;
  }
  return `h${hash}`;
}

export function temProximaPaginaNoHtml(html: string): boolean {
  return /pagination[\s\S]*?(?:rel=["']next["']|>Pr[oó]xima<|>Próxima<)/i.test(html);
}

export function extrairTokenAntiForgery(html: string): string | null {
  const m = html.match(/name=["']__RequestVerificationToken["'][^>]*value=["']([^"']+)["']/i);
  return m?.[1] ?? null;
}
