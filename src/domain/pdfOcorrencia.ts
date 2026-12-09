// PDF de ocorrência na lavagem (ou na entrega ao cliente): dados do item, o problema e as fotos de antes e
// depois lado a lado. Feito à mão (como o resto da exportação) para funcionar
// offline; as fotos entram como JPEG direto no PDF.

export interface FotoPdf { jpeg: Uint8Array; legenda: string }

export interface DadosPdfOcorrencia {
  titulo: string;
  subtitulo: string;
  campos: [string, string][];
  problemas: string[];
  obs: string;
  registro: string;
  antes: FotoPdf[];
  depois: FotoPdf[];
  rodape: string;
  /** rótulos para a ocorrência na entrega; sem eles, os da volta da lavagem */
  rotuloProblema?: string;
  rotuloAntes?: string;
  rotuloDepois?: string;
}

/** Largura, altura e cores de um JPEG, lidas do cabeçalho (marcador SOF). */
export function medidasJpeg(b: Uint8Array): { w: number; h: number; cores: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
    const tam = (b[i + 2] << 8) | b[i + 3];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], cores: b[i + 9] };
    }
    i += 2 + tam;
  }
  return null;
}

const W = 595, H = 842, M = 40;
const esc = (t: string) => t
  .replace(/[–—]/g, '-')
  .replace(/[^\x20-\x7e\xa0-\xff]/g, '?') // Helvetica do PDF só tem os caracteres latinos
  .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const largTexto = (t: string, tam: number) => t.length * tam * 0.5;

/** Quebra o texto em linhas que cabem na largura (estimativa da Helvetica). */
function quebrar(t: string, larg: number, tam: number): string[] {
  const out: string[] = [];
  for (const par of t.split('\n')) {
    let linha = '';
    for (const p of par.split(/\s+/).filter(Boolean)) {
      const tenta = linha ? `${linha} ${p}` : p;
      if (largTexto(tenta, tam) > larg && linha) { out.push(linha); linha = p; } else linha = tenta;
    }
    out.push(linha);
  }
  return out;
}

export function pdfOcorrencia(d: DadosPdfOcorrencia): Uint8Array {
  const enc = (s: string) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };
  const objs: (Uint8Array | string)[] = [];
  const add = (o: Uint8Array | string) => { objs.push(o); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  // imagens: um objeto por foto
  const img = (f: FotoPdf) => {
    const m = medidasJpeg(f.jpeg);
    if (!m) return null;
    const cab = enc(`<< /Type /XObject /Subtype /Image /Width ${m.w} /Height ${m.h} /ColorSpace /${m.cores === 1 ? 'DeviceGray' : m.cores === 4 ? 'DeviceCMYK' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode${m.cores === 4 ? ' /Decode [1 0 1 0 1 0 1 0]' : ''} /Length ${f.jpeg.length} >>\nstream\n`);
    const fim = enc('\nendstream');
    const o = new Uint8Array(cab.length + f.jpeg.length + fim.length);
    o.set(cab); o.set(f.jpeg, cab.length); o.set(fim, cab.length + f.jpeg.length);
    return { n: add(o), ...m, legenda: f.legenda };
  };
  const antes = d.antes.map(img), depois = d.depois.map(img);

  const paginas: { c: string; imgs: number[] }[] = [];
  let pg = { c: '', imgs: [] as number[] }, y = H - M;
  const novaPagina = () => { paginas.push(pg); pg = { c: '', imgs: [] }; y = H - M; };
  const texto = (x: number, tam: number, negrito: boolean, t: string, cor = '0 0 0') => { pg.c += `BT ${cor} rg /${negrito ? 'F2' : 'F1'} ${tam} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${esc(t)}) Tj ET\n`; };
  const retangulo = (x: number, yy: number, w: number, h: number, cor: string) => { pg.c += `${cor} rg ${x} ${yy.toFixed(1)} ${w} ${h.toFixed(1)} re f\n`; };

  // cabeçalho
  texto(M, 9, true, 'CASA TRAMA', '0.55 0.33 0.18'); y -= 22;
  texto(M, 18, true, d.titulo); y -= 16;
  texto(M, 10, false, d.subtitulo, '0.35 0.35 0.35'); y -= 12;
  pg.c += `0.8 0.8 0.8 RG ${M} ${y} m ${W - M} ${y} l 0.6 w S\n`; y -= 20;

  // campos em duas colunas
  const metade = (W - 2 * M) / 2;
  for (let i = 0; i < d.campos.length; i += 2) {
    const par = d.campos.slice(i, i + 2);
    par.forEach(([r], k) => texto(M + k * metade, 8, true, r.toUpperCase(), '0.45 0.45 0.45'));
    y -= 12;
    let linhas = 1;
    par.forEach(([, v], k) => { const ls = quebrar(v || '-', metade - 12, 10.5).slice(0, 3); linhas = Math.max(linhas, ls.length); ls.forEach((l, j) => { const yy = y; y -= j * 13; texto(M + k * metade, 10.5, false, l); y = yy; }); });
    y -= 13 * linhas + 8;
  }

  // problema
  const obs = d.obs.trim() ? quebrar(d.obs.trim(), W - 2 * M - 24, 10.5) : [];
  const altura = 28 + 16 + (obs.length ? obs.length * 14 + 6 : 0) + 16;
  retangulo(M, y - altura + 10, W - 2 * M, altura, '0.99 0.93 0.91');
  retangulo(M, y - altura + 10, 3, altura, '0.75 0.22 0.17');
  y -= 8;
  texto(M + 12, 8, true, d.rotuloProblema ?? 'PROBLEMA ENCONTRADO NA VOLTA', '0.6 0.15 0.1'); y -= 18;
  texto(M + 12, 12, true, d.problemas.join(' · ')); y -= 18;
  for (const l of obs) { texto(M + 12, 10.5, false, l); y -= 14; }
  if (obs.length) y -= 4;
  texto(M + 12, 9, false, d.registro, '0.4 0.4 0.4');
  y -= 34;

  // fotos lado a lado: antes à esquerda, depois à direita
  const gap = 20, colW = (W - 2 * M - gap) / 2, maxH = 230;
  const titulos = () => {
    texto(M, 11, true, `${d.rotuloAntes ?? 'ANTES DA LAVAGEM'} (${antes.length})`); texto(M + colW + gap, 11, true, `${d.rotuloDepois ?? 'DEPOIS DA LAVAGEM'} (${depois.length})`);
    y -= 10;
  };
  titulos();
  const n = Math.max(antes.length, depois.length, 1);
  for (let i = 0; i < n; i++) {
    const par = [antes[i], depois[i]];
    const hs = par.map(f => (f ? Math.min(maxH, colW * f.h / f.w) : 40));
    const hLinha = Math.max(...hs) + 22;
    if (y - hLinha < M + 20) { novaPagina(); titulos(); }
    par.forEach((f, k) => {
      const x0 = M + k * (colW + gap);
      if (!f) {
        if (i === 0) { retangulo(x0, y - 40, colW, 40, '0.95 0.95 0.95'); const yy = y; y -= 24; texto(x0 + 10, 9.5, false, (k === 0 ? d.antes : d.depois).length ? 'Foto em formato não suportado' : 'Sem foto', '0.45 0.45 0.45'); y = yy; }
        return;
      }
      const w = Math.min(colW, maxH * f.w / f.h), h = w * f.h / f.w;
      pg.c += `q ${w.toFixed(1)} 0 0 ${h.toFixed(1)} ${x0.toFixed(1)} ${(y - h).toFixed(1)} cm /Im${f.n} Do Q\n`;
      pg.imgs.push(f.n);
      const yy = y; y -= h + 12; texto(x0, 8.5, false, f.legenda, '0.4 0.4 0.4'); y = yy;
    });
    y -= hLinha;
  }
  paginas.push(pg);

  const kids: string[] = [];
  paginas.forEach((p, i) => {
    const c = p.c + `BT 0.5 0.5 0.5 rg /F1 8 Tf ${M} ${M - 16} Td (${esc(d.rodape)}) Tj ET\nBT 0.5 0.5 0.5 rg /F1 8 Tf ${W - M - 60} ${M - 16} Td (${esc(`Página ${i + 1} de ${paginas.length}`)}) Tj ET\n`;
    const cid = add(`<< /Length ${c.length} >>\nstream\n${c}endstream`);
    const xo = p.imgs.length ? ` /XObject << ${[...new Set(p.imgs)].map(k => `/Im${k} ${k} 0 R`).join(' ')} >>` : '';
    kids.push(`${add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xo} >> /Contents ${cid} 0 R >>`)} 0 R`);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;

  const partes: Uint8Array[] = [];
  let pos = 0;
  const push = (b: Uint8Array) => { partes.push(b); pos += b.length; };
  push(enc('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(pos);
    push(enc(`${i + 1} 0 obj\n`)); push(typeof o === 'string' ? enc(o) : o); push(enc('\nendobj\n'));
  });
  const xref = pos;
  push(enc(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')
    + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`));
  const out = new Uint8Array(pos);
  let o = 0;
  for (const p of partes) { out.set(p, o); o += p.length; }
  return out;
}
